import { deriveTimetableGearFallbacks, extractUgeplanTimetableLessons, UGEPLAN_GEAR_RULES, } from "./daily-driver.js";
import { dedupeActions } from "./dedupe.js";
import { LEAD_DAYS_BY_TYPE } from "./post-layer.js";
import { hashContent } from "./pre-layer.js";
import { actionMatchesChild, getIsoWeekForDate, isCancelledTimetableLesson, isDayOffText, isExcursionText, isThemeWeekText, PE_STRICT_SKEMA_RE, PE_UGEPLAN_PRESENCE_RE, sortActionsByPriority, } from "./skema-rules.js";
import { collectDocSignalsIntoSink, collectSkemaTextSignals, foldChildlessSharedDuplicates, getMondayOfIsoWeekUtc, hasSubstantiveDailyContent, partitionUgeplanSections, shouldSkipSilentPeDate, suppressLowerPriorityUgeGear, } from "./ugeplan-signals.js";
function extractIsoDatePrefix(raw) {
    if (!raw)
        return null;
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(raw.trim());
    return m?.[1] ?? null;
}
function collectPlanSignals(params) {
    const sink = {
        themeWeeks: [],
        offDates: [...(params.calendarOffDates ?? [])],
        excursionDates: [],
        cancelledRules: [],
    };
    for (const p of params.presence ?? []) {
        if (p.statusCode === 1 ||
            p.statusCode === 2 ||
            isDayOffText(p.statusLabel)) {
            sink.offDates.push({ child: p.childName, date: params.todayIso });
        }
        else if (p.statusCode === 4 || isExcursionText(p.statusLabel)) {
            sink.excursionDates.push({ child: p.childName, date: params.todayIso });
        }
    }
    const docsByChildWeek = collectDocSignalsIntoSink(params.weekPlanDocs, params.todayIso, sink);
    const msgs = [
        ...(params.threads ?? []).map((t) => ({
            child: t.childName,
            pub: extractIsoDatePrefix(t.publishedAt) ?? params.todayIso,
            text: `${t.subject}\n${t.bodyText}`,
        })),
        ...(params.posts ?? []).map((p) => ({
            child: p.childName,
            pub: extractIsoDatePrefix(p.publishedAt) ?? params.todayIso,
            text: `${p.title}\n${p.bodyText}`,
        })),
    ];
    for (const msg of msgs) {
        const baseIsoWeek = getIsoWeekForDate(msg.pub) ?? getIsoWeekForDate(params.todayIso) ?? "";
        const weekStartIso = getMondayOfIsoWeekUtc(baseIsoWeek) ?? msg.pub;
        collectSkemaTextSignals({
            text: msg.text,
            ...(msg.child ? { child: msg.child } : {}),
            anchorToday: msg.pub,
            weekStartIso,
            baseIsoWeek,
            allowNextShift: true,
        }, sink);
    }
    for (const a of params.extractedActions) {
        if (a.date && isThemeWeekText(`${a.title} ${a.quote}`)) {
            const isoWeek = getIsoWeekForDate(a.date);
            if (isoWeek) {
                sink.themeWeeks.push({
                    ...(a.child ? { child: a.child } : {}),
                    isoWeek,
                });
            }
        }
    }
    return { sink, docsByChildWeek };
}
function buildSilentPeAlerts(params) {
    const peByChildWeek = new Map();
    for (const lesson of params.calendarLessons) {
        if (lesson.date < params.todayIso ||
            isCancelledTimetableLesson(lesson) ||
            !PE_STRICT_SKEMA_RE.test(lesson.subject)) {
            continue;
        }
        const isoWeek = getIsoWeekForDate(lesson.date);
        if (!isoWeek)
            continue;
        const key = `${(lesson.child ?? "").trim().toLowerCase()}|${isoWeek}`;
        const arr = peByChildWeek.get(key) ?? [];
        arr.push(lesson);
        peByChildWeek.set(key, arr);
    }
    const alerts = [];
    for (const [cwKey, peLessons] of peByChildWeek.entries()) {
        const [childKey = "", isoWeek = ""] = cwKey.split("|");
        const isTheme = params.sink.themeWeeks.some((tw) => tw.isoWeek === isoWeek &&
            actionMatchesChild(tw.child, peLessons[0]?.child));
        if (isTheme)
            continue;
        const docs = params.docsByChildWeek.get(cwKey);
        if (!docs || !hasSubstantiveDailyContent(docs))
            continue;
        const combined = docs
            .map((d) => partitionUgeplanSections(d.sections, d.plainText).allMeaningfulText)
            .join("\n");
        if (PE_UGEPLAN_PRESENCE_RE.test(combined))
            continue;
        const primaryDoc = docs.find((d) => d.provider !== "Huskelisten" && d.provider !== "EasyIQ Opgaver") ?? docs[0];
        const seenDates = new Set();
        for (const lesson of peLessons) {
            if (seenDates.has(lesson.date))
                continue;
            seenDates.add(lesson.date);
            if (shouldSkipSilentPeDate({
                child: lesson.child,
                date: lesson.date,
                isoWeek,
                filteredExtracted: params.filteredExtracted,
                sink: params.sink,
            })) {
                continue;
            }
            params.suppressedGearKeys.add(`${childKey}|${lesson.date}|idraet`);
            const alert = {
                id: hashContent(`silent-pe-cancel|${lesson.child ?? ""}|${lesson.date}`),
                ...(lesson.child ? { child: lesson.child } : {}),
                source: "prose",
                date: lesson.date,
                deadline: null,
                type: "aendring",
                title: "Ingen idræt i ugeplanen (står i skemaet)",
                timePlace: lesson.note ?? null,
                rsvpPhone: null,
                mobilePayBox: null,
                amountDkk: null,
                url: null,
                quote: "Skoleskemaet viser idræt, men det mangler i ugeplanen — tjek ugeplanens intro (Generelt om ugen).",
                prepLeadDays: LEAD_DAYS_BY_TYPE.aendring,
                smsRsvpHref: null,
            };
            alerts.push(alert);
            params.actionSourceMap[alert.id] = primaryDoc
                ? `uge:${primaryDoc.id}`
                : "uge:reconciled";
            params.actionProducedBy[alert.id] = "heuristic";
        }
    }
    return alerts;
}
/**
 * Reconciles Messages/Posts > Ugeplan + "Generelt om ugen" > Fixed Timetable
 * across one or more children, suppressing contradicted gear reminders and
 * sorting results by parent urgency.
 */
export function reconcileFamilyAulaPlan(params) {
    const actionSourceMap = params.actionSourceMap ?? {};
    const actionProducedBy = params.actionProducedBy ?? {};
    const { sink, docsByChildWeek } = collectPlanSignals(params);
    const allOffDates = [
        ...sink.offDates,
        ...params.calendarLessons
            .filter((l) => isDayOffText(l.subject))
            .map((l) => ({ ...(l.child ? { child: l.child } : {}), date: l.date })),
    ];
    const suppressedGearKeys = new Set();
    const filteredExtracted = suppressLowerPriorityUgeGear(params.extractedActions, actionSourceMap, params.todayIso, allOffDates);
    const silentPeAlerts = buildSilentPeAlerts({
        todayIso: params.todayIso,
        calendarLessons: params.calendarLessons,
        docsByChildWeek,
        filteredExtracted,
        sink: { ...sink, offDates: allOffDates },
        suppressedGearKeys,
        actionSourceMap,
        actionProducedBy,
    });
    const activeFixedLessons = params.calendarLessons.filter((lesson) => {
        if (lesson.date < params.todayIso || isCancelledTimetableLesson(lesson))
            return false;
        const isoWeek = getIsoWeekForDate(lesson.date);
        if (!isoWeek)
            return true;
        return !sink.themeWeeks.some((tw) => tw.isoWeek === isoWeek && actionMatchesChild(tw.child, lesson.child));
    });
    const sharedFallbackOpts = {
        offDates: allOffDates,
        excursionDates: [
            ...sink.excursionDates,
            ...activeFixedLessons
                .filter((l) => isExcursionText(l.subject))
                .map((l) => ({
                ...(l.child ? { child: l.child } : {}),
                date: l.date,
            })),
        ],
        suppressedGearKeys,
        cancelledRules: sink.cancelledRules,
    };
    const isSupp = (p) => p === "Huskelisten" || p === "EasyIQ Opgaver" ? 1 : 0;
    const orderedDocs = [...params.weekPlanDocs].sort((a, b) => isSupp(a.provider) - isSupp(b.provider));
    const ugeplanFallbacks = [];
    for (const doc of orderedDocs) {
        const docLessons = extractUgeplanTimetableLessons(doc.plainText, getMondayOfIsoWeekUtc(doc.isoWeek) ?? params.todayIso, doc.childName, doc.id).filter((l) => l.date >= params.todayIso);
        if (docLessons.length === 0)
            continue;
        const docFallbacks = deriveTimetableGearFallbacks(docLessons, [...filteredExtracted, ...silentPeAlerts, ...ugeplanFallbacks], {
            ...sharedFallbackOpts,
            source: "prose",
            gearRules: params.gearRules ?? UGEPLAN_GEAR_RULES,
        });
        for (const fb of docFallbacks) {
            ugeplanFallbacks.push(fb);
            actionSourceMap[fb.id] = `uge:${doc.id}`;
            actionProducedBy[fb.id] = "heuristic";
        }
    }
    const fixedFallbacks = deriveTimetableGearFallbacks(activeFixedLessons, [...filteredExtracted, ...silentPeAlerts, ...ugeplanFallbacks], {
        ...sharedFallbackOpts,
        ...(params.gearRules ? { gearRules: params.gearRules } : {}),
    });
    for (const fb of fixedFallbacks) {
        actionSourceMap[fb.id] = "timetable";
        actionProducedBy[fb.id] = "timetable";
    }
    const fallbacks = [...ugeplanFallbacks, ...fixedFallbacks];
    const sourceContextByKey = {};
    for (const t of params.threads ?? []) {
        sourceContextByKey[`th:${t.threadId}`] =
            `${t.subject} ${t.bodyText.slice(0, 400)}`.trim();
    }
    for (const p of params.posts ?? []) {
        sourceContextByKey[`post:${p.postId}`] =
            `${p.title} ${p.bodyText.slice(0, 400)}`.trim();
    }
    const baseItems = dedupeActions([...filteredExtracted, ...silentPeAlerts], undefined, {
        actionSourceMap,
        sourceContextByKey,
    });
    const consumedBaseIdx = new Set();
    const mergedFallbacks = [];
    for (const fb of fallbacks) {
        const hitIdx = baseItems.findIndex((b, idx) => !consumedBaseIdx.has(idx) && dedupeActions([b, fb]).length === 1);
        if (hitIdx >= 0) {
            const baseItem = baseItems[hitIdx];
            consumedBaseIdx.add(hitIdx);
            mergedFallbacks.push(...(baseItem ? dedupeActions([baseItem, fb]) : [fb]));
        }
        else {
            mergedFallbacks.push(fb);
        }
    }
    const deduped = foldChildlessSharedDuplicates([
        ...baseItems.filter((_, idx) => !consumedBaseIdx.has(idx)),
        ...mergedFallbacks,
    ]);
    return {
        actions: sortActionsByPriority(deduped, params.todayIso),
        silentPeAlerts,
        fallbacks,
        actionSourceMap,
        actionProducedBy,
    };
}
