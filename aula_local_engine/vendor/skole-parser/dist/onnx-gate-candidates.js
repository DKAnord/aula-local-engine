import { addDaysIso, diffDaysIso, extractDeadlineFromText, extractExplicitDates, } from "./danish-date.js";
import { resolveDocAnchorContext } from "./date-grounding.js";
import { dedupeActions, mergeSameDocBirthdayAndRsvp } from "./dedupe.js";
import { isActionableUndatedOnnxHusk } from "./excursion-guards.js";
import { coalesceParagraphs, extractNonDeadlineEventDates, } from "./flyer-helpers.js";
import { isHardAnchoredOnnxAction } from "./governance-and-ocr-guards.js";
import { advanceSegmentDateState, isCohesiveBirthdayDocument, mergeBlockContinuations, pickNonDeadlineSegmentDate, stripAulaCommentHeaders, withTruncatedDeadlineHint, } from "./heuristic-segment-flow.js";
import { isLlmNoiseAction, isOnnxCandidateNoise, isProceedsToClassFundOnly, MENU_DOC_RE, ROUTINE_HOMEWORK_RE, } from "./noise-filters.js";
import { findTimeExpression } from "./ocr-clean.js";
import { buildParagraphTimeRangeResolver, mergeTimeRangeIntoTimePlace, } from "./ocr-place-time.js";
import { collectCancelledActionDates, isCoveredByExisting, isTripOrPackBlockedByCancellation, isVacationOrAutoReplyNoise, mapOnnxLabelToItemType, } from "./onnx-rescue-guards.js";
import { normalizeLlmOutput } from "./post-layer.js";
import { prepareTextChunks } from "./pre-layer.js";
import { buildTitleFromSegment, extractRsvpPaySnippet, extractTimePlace, formatTitleWithSubjectHint, groupCohesiveBlocks, snapTruncatedPrefix, } from "./segment-helpers.js";
import { hasConcreteActionAnchor, isStandingPolicyRule, } from "./standing-rule-guard.js";
import { UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
export { isVacationOrAutoReplyNoise };
const MAX_RESCUE_CANDIDATES = 16;
const REL_TODAY_RE = wordWrap("dagens|i\\s+dag");
const REL_TOMORROW_RE = wordWrap("i\\s+morgen");
const STALE_CANCEL_RE = wordWrap("aflysning|aflyst|lukket");
const UGE_WEEK_RE = ubRegExp(String.raw `${UB_START}uge\s*\d+`, "i");
/** Extracts uncaptured Danish prose/post segments as candidates for CPU ONNX recall rescue. */
export function extractOnnxRescueCandidates(rawText, options, existingActions) {
    const source = options.source ?? "prose";
    if (source === "calendar" || source === "timetable")
        return [];
    const cancelledDates = collectCancelledActionDates(existingActions, options.child);
    const { anchorToday, isStalePublishedDoc: isStaleDoc, anchorWeekStart, rollForwardToday, } = resolveDocAnchorContext({ ...options, source });
    const prep = prepareTextChunks(rawText, {
        today: options.today,
        child: options.child,
        kind: source === "post" ? "post" : "prose",
    });
    const bodyToScan = prep.chunks.map((c) => c.text).join("\n\n");
    if (!bodyToScan.trim())
        return [];
    const bodyDates = extractExplicitDates(bodyToScan, anchorToday);
    const hasRelToday = REL_TODAY_RE.test(bodyToScan);
    const staleRelTomorrowIso = isStaleDoc && options.publishedDateIso && REL_TOMORROW_RE.test(bodyToScan)
        ? addDaysIso(options.publishedDateIso, 1)
        : null;
    const staleCancelBody = isStaleDoc &&
        options.publishedDateIso &&
        bodyDates.length === 0 &&
        diffDaysIso(options.today, options.publishedDateIso) >= 3 &&
        STALE_CANCEL_RE.test(bodyToScan);
    const pastOnlyDocDate = prep.calendarEntries.length === 0
        ? bodyDates.length > 0 && bodyDates.every((d) => d < options.today)
            ? (bodyDates[bodyDates.length - 1] ?? null)
            : isStaleDoc && (hasRelToday || staleCancelBody)
                ? (options.publishedDateIso ?? null)
                : staleRelTomorrowIso &&
                    bodyDates.length === 0 &&
                    staleRelTomorrowIso <= options.today
                    ? staleRelTomorrowIso
                    : null
        : null;
    let inheritedDate = prep.calendarEntries.length === 1
        ? (prep.calendarEntries[0]?.date ?? null)
        : pastOnlyDocDate;
    const isSingleBday = isCohesiveBirthdayDocument(bodyToScan, anchorToday);
    const rawParas = isSingleBday
        ? bodyToScan.trim()
            ? [bodyToScan.trim()]
            : []
        : bodyToScan
            .split(/\n\s*\n+/)
            .map((p) => p.trim())
            .filter(Boolean);
    const paras = coalesceParagraphs(rawParas, false);
    const resolveTimeRange = buildParagraphTimeRangeResolver(paras, {
        stripHeader: stripAulaCommentHeaders,
        findTime: findTimeExpression,
        extractDates: (t) => extractNonDeadlineEventDates(t, anchorToday),
    });
    const candidates = [];
    for (const [paraIndex, para] of paras.entries()) {
        if (UGE_WEEK_RE.test(para) || /:\s/.test(para))
            inheritedDate = pastOnlyDocDate;
        const strippedPara = stripAulaCommentHeaders(para);
        if (!strippedPara || isVacationOrAutoReplyNoise(strippedPara))
            continue;
        const blocks = isSingleBday
            ? [strippedPara]
            : groupCohesiveBlocks(strippedPara, false, anchorToday);
        const merged = mergeBlockContinuations(blocks, false);
        let paraSawRule = false;
        for (const seg of merged) {
            const explicitDates = extractExplicitDates(seg, anchorToday);
            const state = advanceSegmentDateState({
                seg,
                explicitDates,
                anchorToday,
                anchorWeekStart,
                rollForwardToday,
                isStalePublishedDoc: isStaleDoc,
                publishedDateIso: options.publishedDateIso,
                today: options.today,
                inheritedDate,
            });
            if (state.sawDate) {
                inheritedDate = state.inheritedDate;
                paraSawRule = false;
            }
            if (isStandingPolicyRule(seg)) {
                if (!ROUTINE_HOMEWORK_RE.test(seg))
                    paraSawRule = true;
                continue;
            }
            if (paraSawRule && !hasConcreteActionAnchor(seg))
                continue;
            const clean = seg.replace(/\s+/g, " ").trim();
            const candDl = extractDeadlineFromText(clean, anchorToday, anchorWeekStart);
            const candOwnDate = state.staleTodayAnchor ??
                pickNonDeadlineSegmentDate(clean, explicitDates, candDl, anchorToday);
            if (MENU_DOC_RE.test(clean) ||
                isVacationOrAutoReplyNoise(clean) ||
                isOnnxCandidateNoise(clean, { date: candOwnDate, deadline: candDl }))
                continue;
            if (isCoveredByExisting(clean, existingActions))
                continue;
            const candEffectiveDate = candOwnDate ?? (candDl ? null : inheritedDate);
            if (isTripOrPackBlockedByCancellation(candEffectiveDate, mapOnnxLabelToItemType("pakke", clean), cancelledDates))
                continue;
            const candTimeRange = findTimeExpression(clean) === null
                ? resolveTimeRange(candEffectiveDate, paraIndex)
                : null;
            candidates.push({
                segment: clean,
                inheritedDate: state.staleTodayAnchor ?? inheritedDate,
                ...(candTimeRange ? { inheritedTimeRange: candTimeRange } : {}),
                ...(options.subjectHint ? { subjectHint: options.subjectHint } : {}),
            });
            if (candidates.length >= MAX_RESCUE_CANDIDATES)
                return candidates;
        }
    }
    return candidates;
}
/** Applies ONNX CPU gate scores for precision shielding and recall rescue over heuristic actions. */
export function applyOnnxGateToActions(params) {
    const noiseThreshold = params.thresholds?.noiseThreshold ?? 0.65;
    const rescueThreshold = params.thresholds?.rescueThreshold ?? 0.85;
    const kept = [];
    let suppressedCount = 0;
    for (let i = 0; i < params.heuristicActions.length; i += 1) {
        const action = params.heuristicActions[i];
        if (!action)
            continue;
        if (action.source !== "prose" && action.source !== "post") {
            kept.push(action);
            continue;
        }
        const score = params.heuristicGateScores[i];
        if (!score) {
            kept.push(action);
            continue;
        }
        if (isHardAnchoredOnnxAction(action)) {
            kept.push(action);
            continue;
        }
        const effectiveNoiseThreshold = action.amountDkk !== null
            ? Math.max(noiseThreshold, 0.92)
            : noiseThreshold;
        if (score.label === "stoej" &&
            score.probs.stoej >= effectiveNoiseThreshold) {
            suppressedCount += 1;
            continue;
        }
        kept.push(action);
    }
    const { anchorToday, anchorWeekStart, rollForwardToday } = resolveDocAnchorContext(params.options);
    const keptCancelledDates = collectCancelledActionDates(kept, params.options.child);
    const rescueItems = [];
    const rescueCands = params.rescueCandidates ?? [];
    const rescueScores = params.rescueGateScores ?? [];
    for (let i = 0; i < rescueCands.length; i += 1) {
        const cand = rescueCands[i];
        const score = rescueScores[i];
        if (!cand || !score || score.label === "stoej")
            continue;
        const actionableProb = Math.max(score.confidence, 1 - score.probs.stoej);
        if (actionableProb < rescueThreshold)
            continue;
        const explicitDates = extractExplicitDates(cand.segment, anchorToday);
        const deadline = extractDeadlineFromText(cand.segment, anchorToday, anchorWeekStart, { rollForwardToday, allowRollForward: Boolean(rollForwardToday) });
        const itemType = mapOnnxLabelToItemType(score.label, cand.segment);
        const nonDeadlineDate = pickNonDeadlineSegmentDate(cand.segment, explicitDates, deadline, anchorToday) ?? (deadline ? null : cand.inheritedDate);
        if (isTripOrPackBlockedByCancellation(nonDeadlineDate, itemType, keptCancelledDates))
            continue;
        const baseTimePlace = extractTimePlace(cand.segment);
        const timePlace = itemType === "tur" || itemType === "husk"
            ? mergeTimeRangeIntoTimePlace(baseTimePlace, cand.inheritedTimeRange ?? null, findTimeExpression(cand.segment) !== null)
            : baseTimePlace;
        if (isVacationOrAutoReplyNoise(cand.segment) ||
            isOnnxCandidateNoise(cand.segment, {
                date: nonDeadlineDate,
                deadline,
                timePlace,
                skipShortCheck: true,
            }))
            continue;
        if (score.label === "opgave" && isProceedsToClassFundOnly(cand.segment))
            continue;
        if (itemType === "husk" &&
            !nonDeadlineDate &&
            !deadline &&
            !isActionableUndatedOnnxHusk(cand.segment))
            continue;
        const hinted = formatTitleWithSubjectHint(cand.subjectHint, cand.segment, deadline) ??
            cand.segment;
        const rescueQuote = snapTruncatedPrefix(cand.segment, 220, 80);
        rescueItems.push({
            date_text: nonDeadlineDate ?? null,
            date: nonDeadlineDate,
            deadline,
            type: itemType,
            title: buildTitleFromSegment(hinted, itemType, cand.subjectHint),
            time_place: timePlace,
            rsvp_or_pay: withTruncatedDeadlineHint(extractRsvpPaySnippet(cand.segment), rescueQuote, deadline, anchorToday),
            quote: rescueQuote,
        });
    }
    const rescuedActions = rescueItems.length > 0
        ? normalizeLlmOutput(JSON.stringify({ items: rescueItems }), {
            today: params.options.today,
            child: params.options.child,
            source: params.options.source ?? "prose",
            includePast: params.options.includePast,
            weekStartIso: anchorWeekStart,
            subjectHint: params.options.subjectHint,
            publishedDateIso: params.options.publishedDateIso,
        }).actions.filter((a) => !isLlmNoiseAction(a))
        : [];
    const merged = dedupeActions(mergeSameDocBirthdayAndRsvp([...kept, ...rescuedActions]), params.options.today);
    return {
        actions: merged,
        suppressedCount,
        rescuedCount: Math.max(0, merged.length - kept.length),
    };
}
