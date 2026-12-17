import { addDaysIso, extractExplicitDates, parseIsoParts, parseLatestUpcomingWeekday, } from "./danish-date.js";
import { extractNonDeadlineEventDates, INVITATION_FLYER_CUE_RE, SIGN_OFF_PARA_RE, } from "./flyer-helpers.js";
import { hasExtraBirthdayCue } from "./hard-eval-guards.js";
import { isNoiseSegment } from "./noise-filters.js";
import { COZY_NOISE_RE, isConversationalNoNewsIntro, isPastRecapNoise, isUndatedCozyAnticipationNoise, PAST_LOOKBACK_RE, } from "./noise-recap-guards.js";
import { normalizeSalutationKerning } from "./ocr-danish-repair.js";
import { isPureProseTimingSentence } from "./ocr-place-time.js";
import { isSoftClothingPrepContinuation } from "./themeday-and-prep-rules.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
export { withTruncatedDeadlineHint } from "./flyer-helpers.js";
export { stripAulaCommentHeaders } from "./governance-and-ocr-guards.js";
const DEADLINE_CONT_START_RE = ubRegExp(String.raw `^(?:indbetales|betales|deadline|sidste\s+frist|frist|afleveres|bookes)${UB_END}`, "i");
const DEADLINE_CONT_TOPIC_RE = wordWrap("\\p{L}*opgave\\w*|tilmelding|seddel|skema|samtaleark|skole-?hjem|samtale|klassekasse|klassegave|betaling|lejrskole|mobilepay|kr\\.?");
const BRING_CONT_BLOCK_RE = ubRegExp(String.raw `${UB_START}(?:klassekasse|betal\w*|indbetal\w*|mobilepay|s\.?\s*u\.?|senest|tilmelding|svar\s+udbedes)${UB_END}|\d+\s*(?:kr\.?|,-|dkk)`, "i");
export function isBringContinuation(segment, prevSegment) {
    if (/^(?:medbring|tag)\s+ikke(?![\p{L}\d_])/iu.test(segment)) {
        return false;
    }
    const startsGroupBring = /^(?:(?:alle|eleverne|børnene|hvert\s+barn)\s+(?:skal|bedes)\s+(?:medbring|have|tage(?:\s+\S+)?\s+med)|hver\s+(?:familie|elev|deltager)\s+(?:medbring\w*|(?:skal|bedes)\s+(?:medbring|have|tage(?:\s+\S+)?\s+med)))/i.test(segment);
    const startsDirectBring = /^(?:medbring|tag\s+\S+\s+med|husk\s+(?:at\s+)?medbring|husk\s+(?!at\s+(?:betale|tilmelde|melde|svare)))/i.test(segment);
    if (!startsDirectBring && !startsGroupBring) {
        return false;
    }
    if (startsGroupBring) {
        if (extractExplicitDates(segment, "2026-11-29").length > 0 ||
            extractExplicitDates(prevSegment, "2026-11-29").length === 0) {
            return false;
        }
    }
    else if (/^husk\s+/i.test(segment) && !/medbring/i.test(segment)) {
        if (segment.length > 55 ||
            extractExplicitDates(segment, "2026-11-29").length > 0 ||
            extractExplicitDates(prevSegment, "2026-11-29").length === 0) {
            return false;
        }
    }
    if (/aflyst|ingen\s+idræt|lukket|mobilepay|klassekasse/i.test(segment)) {
        return false;
    }
    if (BRING_CONT_BLOCK_RE.test(prevSegment)) {
        return false;
    }
    if (prevSegment.length > 55 &&
        /medbring|pakkeleg|ønsker\s+man/i.test(prevSegment)) {
        return false;
    }
    return (!isNoiseSegment(prevSegment) ||
        (INVITATION_FLYER_CUE_RE.test(prevSegment) &&
            !isPastRecapNoise(prevSegment) &&
            extractExplicitDates(prevSegment, "2026-11-29").length > 0));
}
export function isDeadlineContinuation(segment, prevSegment) {
    return (segment.length < 75 &&
        DEADLINE_CONT_START_RE.test(segment) &&
        DEADLINE_CONT_TOPIC_RE.test(prevSegment));
}
export function mondayOfDateIso(iso) {
    const parts = parseIsoParts(iso);
    if (!parts)
        return undefined;
    const dow = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
    return addDaysIso(iso, -((dow + 6) % 7));
}
const LEADING_DAY_HEADER_RE = /^(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)(?:\s+(?:d\.?\s*)?\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?)?(?=\s*[:-])/i;
const REL_TODAY_ANCHOR_RE = wordWrap("i\\s+dag|dagens");
const REL_TOMORROW_ANCHOR_RE = wordWrap("i\\s+morgen");
const STALE_HANDOVER_PREFIX_RE = ubRegExp(String.raw `^(?:(?:hej(?:\s+(?:med\s+jer|alle(?:\s+forældre)?|forældre))?|kære(?:\s+(?:alle\s+)?forældre)?)[.,!:\s]+)?i\s+dag\s+(?:får|har)\s+(?:jeres\s+|alle\s+)?børn(?:ene)?\s+(?:fået\s+)?en\s+(?:invitation|seddel|indbydelse)\s+med\s+hjem(?:\s+i\s+(?:tasken|skoletasken|rygsækken))?(?:\s*(?:[-–:,]+\s*(?:og\s+)?|\.\s+|\s+(?:til|om)${UB_END})\s*|\s*)`, "i");
/** Strips stale "I dag får jeres børn en invitation/seddel med hjem…" handover openers. */
export function stripStaleHandoverPrefix(raw) {
    return normalizeSalutationKerning(raw)
        .replace(STALE_HANDOVER_PREFIX_RE, "")
        .trim();
}
/** Resolves a clean subject-derived title when stripping a handover prefix leaves only a bare date or empty line. */
export function resolveStaleHandoverSubjectFallback(subjectHint, skipHintRe) {
    const cleanHint = subjectHint?.replace(/\s+/g, " ").trim();
    if (!cleanHint || skipHintRe.test(cleanHint))
        return null;
    return cleanHint.replace(/^(?:invitation|indbydelse)\s+til\s+/i, "");
}
/** Anchors stale relative "i dag"/"i morgen" segments (without future dates) to `publishedDateIso`. */
export function resolveStaleRelativeTodayAnchor(seg, explicitDates, options) {
    if (!options.isStalePublishedDoc || !options.publishedDateIso)
        return null;
    const hasTomorrow = REL_TOMORROW_ANCHOR_RE.test(seg);
    if (!hasTomorrow && !REL_TODAY_ANCHOR_RE.test(seg))
        return null;
    if (explicitDates.some((d) => d >= options.today))
        return null;
    return hasTomorrow
        ? addDaysIso(options.publishedDateIso, 1)
        : options.publishedDateIso;
}
/** Advances segment date inheritance while keeping stale relative-"i dag" segments anchored to `publishedDateIso`. */
export function advanceSegmentDateState(params) {
    const staleTodayAnchor = resolveStaleRelativeTodayAnchor(params.seg, params.explicitDates, {
        isStalePublishedDoc: params.isStalePublishedDoc,
        publishedDateIso: params.publishedDateIso,
        today: params.today,
    });
    const nonDlDates = extractNonDeadlineEventDates(params.seg, params.anchorToday);
    if (!staleTodayAnchor &&
        params.explicitDates.length > 0 &&
        nonDlDates.length === 0 &&
        params.inheritedDate !== null) {
        return {
            staleTodayAnchor: null,
            inheritedDate: params.inheritedDate,
            sawDate: false,
        };
    }
    const next = staleTodayAnchor ??
        resolveSegmentInheritedDate(params.seg, params.explicitDates, params.anchorToday, params.anchorWeekStart, params.rollForwardToday, nonDlDates, params.today);
    if (!next) {
        return {
            staleTodayAnchor: null,
            inheritedDate: params.inheritedDate,
            sawDate: false,
        };
    }
    const keepFutureInherited = Boolean(staleTodayAnchor) &&
        params.inheritedDate !== null &&
        params.inheritedDate >= params.today;
    return {
        staleTodayAnchor,
        inheritedDate: keepFutureInherited ? params.inheritedDate : next,
        sawDate: true,
    };
}
/** Resolves the inherited section date for a segment, prioritizing leading day headers and non-deadline dates over embedded deadline dates. */
export function resolveSegmentInheritedDate(seg, explicitDates, anchorToday, anchorWeekStart, rollForwardToday, nonDeadlineDates, recurringRefToday) {
    const leadingMatch = LEADING_DAY_HEADER_RE.exec(seg);
    if (leadingMatch?.[0]) {
        const leadingDate = extractExplicitDates(leadingMatch[0], anchorToday)[0] ??
            parseLatestUpcomingWeekday(leadingMatch[0], anchorToday, anchorWeekStart, rollForwardToday, recurringRefToday);
        if (leadingDate)
            return leadingDate;
    }
    const eventDates = nonDeadlineDates ?? extractNonDeadlineEventDates(seg, anchorToday);
    if (eventDates[0])
        return eventDates[0];
    if (explicitDates[0])
        return explicitDates[0];
    return parseLatestUpcomingWeekday(seg, anchorToday, anchorWeekStart, rollForwardToday, recurringRefToday);
}
const LEADING_ROW_DATE_PREFIX_RE = /^(?:(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|lordag|søndag|sondag)(?:\s+(?:d\.?|den))?\s+(?:\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?|\d{1,2}\.?\s+(?:jan|feb|mar|apr|maj|juni|jun|juli|jul|aug|august|sep|sept|september|okt|oktober|nov|november|dec|december)[a-zæøå]*\.?(?:\s+\d{4})?)|(?:d\.?\s*)?\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?)\s*(?::|[-–](?!\s*\d{1,2}[/.]\d{1,2}))\s*([\s\S]+)$/i;
const NON_BDAY_SCHOOL_TOPIC_RE = wordWrap([
    "klassekasse\\w*",
    "mobilepay",
    "skole-?hjem",
    "ferie-?registrering",
    "månede?sopgave\\w*",
    "salatbar\\w*",
    "kantine\\w*",
    "skolebod\\w*",
    "idrætstøj",
    "svømmetøj",
    "biblioteksbøger\\w*",
    "aflyst",
    "aflysning",
    "skemaændring",
    "forældremøde\\w*",
    "udflugt\\w*",
    "lejrskole\\w*",
]);
/** Picks the event date for a segment, preferring explicit post-colon event dates over a leading row date prefix. */
export function pickNonDeadlineSegmentDate(seg, explicitDates, deadline, anchorToday) {
    const rowMatch = LEADING_ROW_DATE_PREFIX_RE.exec(seg);
    if (rowMatch?.[1]) {
        const postDates = extractExplicitDates(rowMatch[1], anchorToday);
        const postEventDate = postDates.find((d) => d !== deadline);
        if (postEventDate)
            return postEventDate;
    }
    return explicitDates.find((d) => d !== deadline) ?? null;
}
/** True when a non-photo message/post is a single cohesive birthday invitation (<= 1 event date, no past recap or separate school topics). */
export function isCohesiveBirthdayDocument(text, anchorToday) {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > 900)
        return false;
    if (!/f[øo]dselsdag|foedselsdag/i.test(trimmed) &&
        !hasExtraBirthdayCue(trimmed))
        return false;
    if (NON_BDAY_SCHOOL_TOPIC_RE.test(trimmed))
        return false;
    if (COZY_NOISE_RE.test(trimmed) || isPastRecapNoise(trimmed))
        return false;
    const paras = trimmed
        .split(/\n\s*\n+/)
        .map((p) => p.trim())
        .filter(Boolean);
    if (paras.some((p) => PAST_LOOKBACK_RE.test(p)))
        return false;
    return extractNonDeadlineEventDates(trimmed, anchorToday).length <= 1;
}
const BDAY_WORD_RE = wordWrap(String.raw `f[øo]dselsdag\w*|foedselsdag\w*`);
const SIGN_OFF_START_RE = ubRegExp(String.raw `${UB_START}(?:hilsner|hilsen|mvh|kh|dbh|fra)\s*[:.,-]?$`, "i");
/** Merges bring, deadline, and birthday sign-off continuation segments onto their preceding block. */
export function mergeBlockContinuations(blocks, includeBirthdaySignOff = false) {
    const merged = [];
    for (const seg of blocks) {
        const prev = merged[merged.length - 1];
        const isBdaySignOff = includeBirthdaySignOff &&
            Boolean(prev) &&
            (BDAY_WORD_RE.test(prev ?? "") || hasExtraBirthdayCue(prev ?? "")) &&
            ((seg.length < 80 && SIGN_OFF_PARA_RE.test(seg)) ||
                (SIGN_OFF_START_RE.test(prev ?? "") &&
                    /^[A-ZÆØÅ][a-zæøå]{1,24}[.!]?$/.test(seg)));
        const isProseTimingCont = Boolean(prev) &&
            isPureProseTimingSentence(seg) &&
            extractExplicitDates(seg, "2026-11-29").length === 0 &&
            !isNoiseSegment(prev ?? "");
        if (prev &&
            (isBringContinuation(seg, prev) ||
                isSoftClothingPrepContinuation(seg, prev) ||
                isDeadlineContinuation(seg, prev) ||
                isProseTimingCont ||
                isBdaySignOff)) {
            merged[merged.length - 1] = isBdaySignOff
                ? `${prev}\n${seg}`
                : `${prev} ${seg}`;
        }
        else {
            merged.push(seg);
        }
    }
    return merged;
}
/** Filters bare undated title echoes when `bodyText` is solely a recap, no-news intro, or undated anticipation. */
export function filterRecapTitleEchoes(actions, bodyText, title) {
    if (!isPastRecapNoise(bodyText) &&
        !isConversationalNoNewsIntro(bodyText) &&
        !isUndatedCozyAnticipationNoise(bodyText)) {
        return actions;
    }
    const titleKey = title.trim().toLowerCase();
    return actions.filter((a) => a.date !== null ||
        a.deadline !== null ||
        a.timePlace !== null ||
        a.rsvpPhone !== null ||
        a.mobilePayBox !== null ||
        a.amountDkk !== null ||
        a.quote.trim().toLowerCase() !== titleKey);
}
