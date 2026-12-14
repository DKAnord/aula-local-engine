import { addDaysIso, coerceNullString, diffDaysIso, extractDeadlineFromText, extractExplicitDates, parseDanishDate, parseIsoParts, parseLatestUpcomingWeekday, resolveMonthlyOrdinalWeekday, resolveSchoolYearDate, } from "./danish-date.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
const BARE_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const PAST_WEEKDAY_IDIOM_RE = ubRegExp(String.raw `${UB_START}i\s+\p{L}+s${UB_END}`, "gi");
const WEEKDAY_GLOBAL_RE = wordWrap([
    "mandag",
    "tirsdag",
    "onsdag",
    "torsdag",
    "fredag",
    "lørdag",
    "lordag",
    "søndag",
    "sondag",
], "gi");
const NEXT_WORD_RE = wordWrap(["næste"]);
const TODAY_WORD_RE = wordWrap(["i\\s+dag", "dagens"]);
const TOMORROW_WORD_RE = wordWrap(["i\\s+morgen"]);
const MULTI_DATE_SUBJECT_SKIP_RE = wordWrap([
    "årshjul\\w*",
    "årsplan\\w*",
    "månedsplan\\w*",
    "ugeplan\\w*",
    "ugebrev\\w*",
    "nyhedsbrev\\w*",
]);
/** Resolves published-date anchoring and weekday roll-forward context for a document. */
export function resolveDocAnchorContext(params) {
    const ignoreStale = params.source === "photo" && !params.respectPhotoPublishedDate;
    const anchorToday = params.publishedDateIso ?? params.today;
    const isStalePublishedDoc = Boolean(!ignoreStale &&
        params.publishedDateIso &&
        params.publishedDateIso < params.today);
    const isStaleAnchor = Boolean(isStalePublishedDoc ||
        (!ignoreStale &&
            params.weekStartIso &&
            params.weekStartIso < params.today));
    let derivedWeekStart;
    if (isStalePublishedDoc && params.publishedDateIso) {
        const p = parseIsoParts(params.publishedDateIso);
        if (p) {
            const dow = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
            derivedWeekStart = addDaysIso(params.publishedDateIso, -((dow + 6) % 7));
        }
    }
    const anchorWeekStart = params.weekStartIso ?? derivedWeekStart;
    return {
        anchorToday,
        isStalePublishedDoc,
        isStaleAnchor,
        anchorWeekStart,
        rollForwardToday: isStaleAnchor ? undefined : params.today,
    };
}
/** Extracts a single unambiguous non-deadline explicit event date from `subjectHint`. */
export function extractSingleSubjectEventDate(subjectHint, anchorTodayIso) {
    const cleaned = coerceNullString(subjectHint);
    if (!cleaned || MULTI_DATE_SUBJECT_SKIP_RE.test(cleaned))
        return null;
    const explicit = extractExplicitDates(cleaned, anchorTodayIso);
    if (explicit.length === 0)
        return null;
    const dl = extractDeadlineFromText(cleaned, anchorTodayIso);
    const eventDates = dl ? explicit.filter((d) => d !== dl) : explicit;
    return eventDates.length === 1 ? (eventDates[0] ?? null) : null;
}
/** Snaps an LLM-hallucinated future year (>270d ahead without year in source) to the active school year. */
export function snapHallucinatedYear(iso, contextText, todayIso) {
    if (!iso)
        return null;
    const parts = parseIsoParts(iso);
    if (!parts)
        return iso;
    try {
        if (diffDaysIso(iso, todayIso) > 270 &&
            !contextText.includes(String(parts.year))) {
            return resolveSchoolYearDate(parts.month, parts.day, todayIso) ?? iso;
        }
    }
    catch {
        return iso;
    }
    return iso;
}
function getIsoUtcDow(iso) {
    const p = parseIsoParts(iso);
    if (!p)
        return null;
    return new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
}
export function groundDate(emittedDate, dateText, itemContextText, todayIso, weekStartIso, recurringRefToday) {
    const cleanedDateText = coerceNullString(dateText);
    const usableDateText = cleanedDateText &&
        BARE_ISO_RE.test(cleanedDateText) &&
        !itemContextText.includes(cleanedDateText)
        ? null
        : cleanedDateText;
    if (usableDateText) {
        const explicitFromDateText = extractExplicitDates(usableDateText, todayIso);
        if (explicitFromDateText[0])
            return explicitFromDateText[0];
    }
    const snapCtx = [usableDateText, itemContextText].filter(Boolean).join(" ");
    const emittedIso = snapHallucinatedYear(parseDanishDate(emittedDate, todayIso, weekStartIso, {
        recurringRefToday,
    }), snapCtx, todayIso);
    const contextExplicit = extractExplicitDates(itemContextText, todayIso);
    if (contextExplicit.length === 1 && contextExplicit[0]) {
        if (!emittedIso || emittedIso !== contextExplicit[0]) {
            return contextExplicit[0];
        }
    }
    if (contextExplicit.length === 0) {
        const monthlyOrdinal = resolveMonthlyOrdinalWeekday(itemContextText, todayIso, { recurringRefToday });
        if (monthlyOrdinal)
            return monthlyOrdinal;
    }
    if (emittedIso) {
        let mentionedDows = new Set();
        if (contextExplicit.length === 0) {
            const strippedCtx = snapCtx.replace(PAST_WEEKDAY_IDIOM_RE, " ");
            const weekdayMentions = [...strippedCtx.matchAll(WEEKDAY_GLOBAL_RE)];
            if (weekdayMentions.length > 0) {
                mentionedDows = new Set();
                for (const m of weekdayMentions) {
                    if (!m[0])
                        continue;
                    const resolved = parseDanishDate(m[0], todayIso, weekStartIso);
                    const dow = resolved ? getIsoUtcDow(resolved) : null;
                    if (dow !== null)
                        mentionedDows.add(dow);
                }
                const emittedDow = getIsoUtcDow(emittedIso);
                const pastWeekOverflow = Boolean(weekStartIso &&
                    weekStartIso < todayIso &&
                    !NEXT_WORD_RE.test(snapCtx) &&
                    !TOMORROW_WORD_RE.test(snapCtx) &&
                    emittedIso > addDaysIso(weekStartIso, 6));
                if (mentionedDows.size > 0 &&
                    ((emittedDow !== null && !mentionedDows.has(emittedDow)) ||
                        pastWeekOverflow)) {
                    const override = (usableDateText
                        ? parseDanishDate(usableDateText, todayIso, weekStartIso, {
                            recurringRefToday,
                        })
                        : null) ??
                        parseLatestUpcomingWeekday(itemContextText, todayIso, weekStartIso, undefined, recurringRefToday);
                    if (override)
                        return override;
                }
            }
        }
        if (emittedIso === todayIso &&
            mentionedDows.size === 0 &&
            !contextExplicit.includes(emittedIso) &&
            !TODAY_WORD_RE.test(itemContextText)) {
            const rfToday = weekStartIso && weekStartIso < todayIso ? undefined : todayIso;
            const ctxDate = (usableDateText
                ? parseDanishDate(usableDateText, todayIso, weekStartIso, {
                    recurringRefToday,
                })
                : null) ??
                parseLatestUpcomingWeekday(itemContextText, todayIso, weekStartIso, rfToday, recurringRefToday);
            if (ctxDate && ctxDate !== todayIso)
                return ctxDate;
        }
        return emittedIso;
    }
    return parseDanishDate(usableDateText, todayIso, weekStartIso, {
        recurringRefToday,
    });
}
