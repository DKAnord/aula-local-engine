import { addDaysIso, coerceNullString, DOW_MON0_MAP, diffDaysIso, extractMonthlyOrdinalPhrase, ORD_MONTH_MAP, parseIsoParts, resolveMonthlyOrdinalWeekday, resolveRecurringMonthlyWeekday, resolveSchoolYearDate, resolveTomorrowWithOptionalWeekday, } from "./iso-date.js";
import { maskProseClockTimes } from "./ocr-place-time.js";
import { UB_END, UB_START, ubRegExp, ubWrap, wordWrap, } from "./unicode-boundary.js";
export { addDaysIso, coerceNullString, diffDaysIso, extractMonthlyOrdinalPhrase, parseIsoParts, resolveMonthlyOrdinalWeekday, resolveRecurringMonthlyWeekday, resolveSchoolYearDate, };
export const AULA_POST_META_LINE_RE = /^(?:(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)\s+\d{1,2}[./]\d{1,2}|i\s+(?:går|dag)\s+kl\.?\s*\d{1,2}[:.]\d{2})\s*[•·\-–]\s*til\s+/i;
const DANISH_MONTHS = ORD_MONTH_MAP;
const WEEKDAY_OFFSETS = DOW_MON0_MAP;
const SLASH_UNIT_AFTER_RE = ubRegExp(String.raw `^(?:[.\s-]*(?:l|liter|dl|cl|ml|kg|g|tsk|spsk|stk|km\/t)${UB_END}|[.\s-]+(?:time(?:rs|r)?|t|klasse(?:r|n|trin)?)${UB_END}|(?:\.\s*|\s+|-)kl(?:\.(?!\s*\d)|${UB_END}(?!\.?\s*\d)))`, "i");
const DOT_PREFIX_BEFORE_RE = ubRegExp(String.raw `${UB_START}(?:kapitel|kap|afsnit|opgave|opg|side|s|kl|nr|pkt|fig|figur)\.?[\s]*$`, "i");
const STRIP_KL_CLOCK_RE = ubRegExp(String.raw `(?:${UB_START}kl\.?\s*|${UB_START}fra\s+)\d{1,2}[.:]\d{2}(?:\s*[-–]\s*\d{1,2}[.:]\d{2})?`, "gi");
const STRIP_RANGE_CLOCK_RE = ubRegExp(ubWrap(String.raw `\d{1,2}[.:]\d{2}\s*[-–]\s*\d{1,2}[.:]\d{2}`), "g");
const STRIP_COLON_CLOCK_RE = ubRegExp(ubWrap(String.raw `\d{1,2}:\d{2}`), "g");
const ISO_DATE_MATCH_RE = ubRegExp(String.raw `${UB_START}(\d{4}-\d{2}-\d{2})${UB_END}`, "g");
const MONTH_DATE_MATCH_RE = ubRegExp(String.raw `(?:d\.\s*)?(\d{1,2})\.?\s+(januar|jan|februar|feb|marts|mar|april|apr|maj|juni|jun|juli|jul|august|aug|september|sept|sep|oktober|okt|november|nov|december|dec)\.?(?:\s+(\d{4}))?(?=$|[^\p{L}\d_])`, "gi");
const DOT_DATE_MATCH_RE = ubRegExp(String.raw `(?:^|[^\d])(${UB_START}[Dd]\.\s*)?(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?\.?(?=$|[^\d:])`, "g");
const TODAY_WORD_RE = wordWrap("i\\s+dag|dagens", "");
const WEEKDAY_WORD_RE = wordWrap("mandag|tirsdag|onsdag|torsdag|fredag|lørdag|lordag|søndag|sondag");
const NEXT_WORD_RE = wordWrap("næste");
const PAST_WEEKDAY_IDIOM_RE = ubRegExp(String.raw `${UB_START}i\s+\p{L}+s${UB_END}`, "i");
const PAST_WEEKDAY_IDIOM_GLOBAL_RE = ubRegExp(String.raw `${UB_START}i\s+\p{L}+s${UB_END}`, "gi");
const FORWARD_WEEKDAY_CUE_RE = wordWrap("(?:på|inden|senest|til|før)\\s+(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)");
const MULTI_WEEKDAY_RE = wordWrap("(?:i\\s+morgen(?:\\s*,?\\s*|\\s*\\(\\s*)|(?:på|inden|senest|til|før|næste)\\s+)?(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|lordag|sondag)", "gi");
const DEADLINE_SU_DOTS_RE = ubRegExp(String.raw `${UB_START}s\.\s*u(?:\.|${UB_END})`, "gi");
const DEADLINE_ABBR_MASK_RE = ubRegExp(String.raw `${UB_START}(su|d|kl|nr|ml|maks|max)\.`, "gi");
const RSVP_FOER_VERB_SOURCE = String.raw `(?:giv(?:e|er)?\s+(?:gerne\s+)?(?:os\s+|mig\s+)?besked|send(?:e)?\s+(?:gerne\s+)?besked|bekræft(?:e)?|meld(?:e)?\s+tilbage|indberet(?:tes|te)?|upload(?:es|e)?|aflever(?:es|e)?|tilmeld(?:es|e)?|svar(?:e)?)`;
export const RSVP_FOER_DEADLINE_SOURCE = String.raw `${UB_START}${RSVP_FOER_VERB_SOURCE}${UB_END}(?:[^.!?\n…]|\.(?!\s+[A-ZÆØÅ]|$)){0,110}${UB_START}før(?=\s+(?:(?:kl|d)[.\uE000]?\s*\d|den\s+\d|\d|(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|i\s+morgen)(?=$|[^\p{L}\d_])))`;
const DEADLINE_TRIGGER_RE = ubRegExp(String.raw `(?:${UB_START}(?:senest|inden|sidste\s+frist|(?:ny|forlænget|opdateret)\s+frist|frist(?:en)?(?=\s*(?:er(?:\s+(?:forlænget|ændret|flyttet|rykket))?|:|(?:d\.?|den)\s*\d|\d{1,2}[/.]\d{1,2}|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|i\s+morgen))|deadline|tømm(?:er|es)|rydd(?:er|es))${UB_END}|${UB_START}(?:s\uE000u|su)(?=\s|\uE000|:|$)|${UB_START}komment[eé]r(?:e)?${UB_END}(?:[^.!?\n…]|\.(?!\s+[A-ZÆØÅ]|$)){0,40}${UB_START}(?:før|inden)${UB_END}|${RSVP_FOER_DEADLINE_SOURCE})[^.!?\n…]{0,75}[^\s.!?\n…]*|${UB_START}(?:d\uE000?\s*)?\d{1,2}(?:\uE000|\/)\d{1,2}(?:(?:\uE000|\/)\d{2,4})?\s+(?:til|på)\s+(?:tlf\.?|telefon|sms|mobil)(?=\s|\uE000|:|\d|${UB_END})`, "gi");
const ML_BETWEEN_BEFORE_CLOCK_RE = ubRegExp(String.raw `${UB_START}ml\.?(?=\s+(?:kl\.?\s*)?\d{1,2}[:.]\d{2})`, "gi");
const SLASH_DATE_PREFIX_BEFORE_RE = ubRegExp(String.raw `(?:${UB_START}(?:d|den)\.?|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)\s*$`, "i");
/** Replaces time-range abbreviation `ml.` ("mellem") before clock times so preceding slash dates are not rejected as milliliters (`ml`). */
export function normalizeMellemAbbrBeforeClock(text) {
    return text.replace(ML_BETWEEN_BEFORE_CLOCK_RE, "mellem");
}
/** Returns true when text immediately following a `N/M` slash token indicates a fraction, grade, or speed unit rather than a date. */
export function isNonDateSlashUnitAfter(after) {
    return SLASH_UNIT_AFTER_RE.test(after);
}
/** Returns true when text immediately preceding a `N.M` dot token indicates a chapter, section, task, page, or clock marker. */
export function isNonDateDotPrefixBefore(before) {
    return DOT_PREFIX_BEFORE_RE.test(before);
}
function stripClockTimes(text) {
    return maskProseClockTimes(normalizeMellemAbbrBeforeClock(text))
        .replace(STRIP_KL_CLOCK_RE, " ")
        .replace(STRIP_RANGE_CLOCK_RE, " ")
        .replace(STRIP_COLON_CLOCK_RE, " ");
}
function collectExplicitMatches(text, todayIso) {
    const cleaned = stripClockTimes(text);
    const found = [];
    for (const m of cleaned.matchAll(ISO_DATE_MATCH_RE)) {
        if (m[1] && parseIsoParts(m[1])) {
            found.push({ index: m.index ?? 0, iso: m[1] });
        }
    }
    const slashRe = /(?:^|[^\d])(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4})|-(\d{2}|\d{4})(?![/.]\d))?(?=$|[^\d])/g;
    for (const m of cleaned.matchAll(slashRe)) {
        if (!m[1] || !m[2])
            continue;
        const idx = m.index ?? 0;
        const tokenStart = idx + (/^\D/.test(m[0]) ? 1 : 0);
        const before = cleaned.slice(Math.max(0, tokenStart - 20), tokenStart);
        const after = cleaned.slice(idx + m[0].length);
        const dashYear = m[4] && (m[4].length === 4 || Number(m[4]) >= 20)
            ? Number(m[4])
            : undefined;
        const year = m[3] ? Number(m[3]) : dashYear;
        if (!m[3] &&
            dashYear === undefined &&
            isNonDateSlashUnitAfter(after) &&
            !SLASH_DATE_PREFIX_BEFORE_RE.test(before)) {
            continue;
        }
        const iso = resolveSchoolYearDate(Number(m[2]), Number(m[1]), todayIso, year);
        if (iso)
            found.push({ index: idx, iso });
    }
    for (const m of cleaned.matchAll(MONTH_DATE_MATCH_RE)) {
        if (!m[1] || !m[2])
            continue;
        const month = DANISH_MONTHS[m[2].toLowerCase()];
        if (!month)
            continue;
        const year = m[3] ? Number(m[3]) : undefined;
        const iso = resolveSchoolYearDate(month, Number(m[1]), todayIso, year);
        if (iso)
            found.push({ index: m.index ?? 0, iso });
    }
    for (const m of cleaned.matchAll(DOT_DATE_MATCH_RE)) {
        if (!m[2] || !m[3])
            continue;
        const hasPrefixOrYear = Boolean(m[1]) || Boolean(m[4]);
        const idx = m.index ?? 0;
        const tokenStart = idx + (!m[1] && /^\D/.test(m[0]) ? 1 : 0);
        const before = cleaned.slice(Math.max(0, tokenStart - 20), tokenStart);
        const after = cleaned.slice(idx + m[0].length);
        if (/^\.\d/.test(after))
            continue;
        if (!hasPrefixOrYear && isNonDateDotPrefixBefore(before))
            continue;
        const year = m[4] ? Number(m[4]) : undefined;
        const iso = resolveSchoolYearDate(Number(m[3]), Number(m[2]), todayIso, year);
        if (iso)
            found.push({ index: idx, iso });
    }
    found.sort((a, b) => a.index - b.index);
    return found;
}
export function extractExplicitDates(text, todayIso) {
    const seen = new Set();
    const ordered = [];
    for (const match of collectExplicitMatches(text, todayIso)) {
        if (!seen.has(match.iso)) {
            seen.add(match.iso);
            ordered.push(match.iso);
        }
    }
    return ordered;
}
export function parseDanishDate(raw, todayIso, weekStartIso, options) {
    const text = coerceNullString(raw);
    if (!text)
        return null;
    const explicit = collectExplicitMatches(text, todayIso);
    if (explicit[0])
        return explicit[0].iso;
    const monthlyOrdinal = resolveMonthlyOrdinalWeekday(text, todayIso, options);
    if (monthlyOrdinal)
        return monthlyOrdinal;
    const lower = text.toLowerCase();
    if (TODAY_WORD_RE.test(lower))
        return todayIso;
    const weekdayMatch = WEEKDAY_WORD_RE.exec(lower);
    const targetDow = weekdayMatch?.[0]
        ? WEEKDAY_OFFSETS[weekdayMatch[0].toLowerCase()]
        : undefined;
    const tomorrowIso = resolveTomorrowWithOptionalWeekday(lower, todayIso, weekdayMatch?.[0], targetDow);
    if (tomorrowIso)
        return tomorrowIso;
    if (targetDow !== undefined) {
        const today = parseIsoParts(todayIso);
        if (!today)
            return null;
        const utcDow = new Date(Date.UTC(today.year, today.month - 1, today.day)).getUTCDay();
        const mondayIso = weekStartIso ?? addDaysIso(todayIso, -((utcDow + 6) % 7));
        const isNextWeek = NEXT_WORD_RE.test(lower);
        let resolved = addDaysIso(mondayIso, targetDow + (isNextWeek ? 7 : 0));
        if (!isNextWeek && !PAST_WEEKDAY_IDIOM_RE.test(lower)) {
            const forwardToday = options?.rollForwardToday ??
                (options?.allowRollForward ? todayIso : undefined);
            const isPastWeekScoped = Boolean(weekStartIso &&
                (weekStartIso < todayIso ||
                    (forwardToday && weekStartIso < forwardToday)));
            if (!isPastWeekScoped &&
                forwardToday &&
                (options?.allowRollForward || FORWARD_WEEKDAY_CUE_RE.test(lower)) &&
                resolved < forwardToday) {
                resolved = addDaysIso(resolved, 7);
            }
        }
        return resolved;
    }
    return null;
}
/**
 * Resolves multi-weekday Danish sentences (e.g. "byttet rundt tirsdag og torsdag,
 * husk biblioteksbøger torsdag") to the upcoming weekday when `rollForwardToday` applies.
 */
export function parseLatestUpcomingWeekday(text, anchorToday, anchorWeekStart, rollForwardToday, recurringRefToday) {
    const cleaned = text.replace(PAST_WEEKDAY_IDIOM_GLOBAL_RE, " ");
    const monthlyOrdinal = resolveMonthlyOrdinalWeekday(cleaned, anchorToday, {
        rollForwardToday,
        recurringRefToday,
    });
    if (monthlyOrdinal)
        return monthlyOrdinal;
    const matches = [...cleaned.matchAll(MULTI_WEEKDAY_RE)];
    if (matches.length <= 1) {
        return parseDanishDate(cleaned, anchorToday, anchorWeekStart, {
            rollForwardToday,
            recurringRefToday,
        });
    }
    const candidates = [];
    for (const m of matches) {
        if (!m[0])
            continue;
        const iso = parseDanishDate(m[0], anchorToday, anchorWeekStart, {
            rollForwardToday,
        });
        if (iso)
            candidates.push(iso);
    }
    if (candidates.length === 0)
        return null;
    if (rollForwardToday) {
        const upcoming = candidates.filter((d) => d >= rollForwardToday);
        if (upcoming.length > 0)
            return upcoming[upcoming.length - 1] ?? null;
    }
    return candidates[candidates.length - 1] ?? null;
}
export { groundDate, snapHallucinatedYear } from "./date-grounding.js";
const ISO_WEEK_DEADLINE_RE = wordWrap("(?:i\\s+)?uge\\s*(\\d{1,2})");
function resolveIsoWeekFriday(weekNum, todayIso) {
    if (!Number.isInteger(weekNum) || weekNum < 1 || weekNum > 53)
        return null;
    const parts = parseIsoParts(todayIso);
    if (!parts)
        return null;
    const year = parts.month >= 8 && weekNum <= 26 ? parts.year + 1 : parts.year;
    const jan4 = new Date(Date.UTC(year, 0, 4));
    const jan4Dow = (jan4.getUTCDay() + 6) % 7; // Mon=0..Sun=6
    const week1Mon = addDaysIso(`${year}-01-04`, -jan4Dow);
    return addDaysIso(week1Mon, (weekNum - 1) * 7 + 4);
}
export function extractDeadlineFromText(text, todayIso, weekStartIso, options) {
    const placeholder = "\uE000";
    const masked = text
        .replace(DEADLINE_SU_DOTS_RE, (m) => m.replace(/\./g, placeholder).replace(/\s+/g, ""))
        .replace(DEADLINE_ABBR_MASK_RE, `$1${placeholder}`)
        .replace(/(?<=\d)\.(?=\d)/g, placeholder)
        .replace(/(?<=\d)\.(?=\s|$)/g, placeholder);
    const isPastWeekScoped = Boolean(weekStartIso && weekStartIso < todayIso);
    const rfToday = isPastWeekScoped
        ? undefined
        : options && "rollForwardToday" in options
            ? options.rollForwardToday
            : todayIso;
    const parseOpts = {
        allowRollForward: isPastWeekScoped
            ? false
            : (options?.allowRollForward ?? false),
        ...(rfToday ? { rollForwardToday: rfToday } : {}),
    };
    let firstFallback = null;
    for (const m of masked.matchAll(DEADLINE_TRIGGER_RE)) {
        const restored = m[0].replaceAll(placeholder, ".");
        const parsed = parseDanishDate(restored, todayIso, weekStartIso, parseOpts);
        if (parsed) {
            if (extractExplicitDates(restored, todayIso).length > 0)
                return parsed;
            firstFallback ??= parsed;
            continue;
        }
        const wk = ISO_WEEK_DEADLINE_RE.exec(restored);
        if (wk?.[1]) {
            const isoFri = resolveIsoWeekFriday(Number(wk[1]), todayIso);
            if (isoFri)
                firstFallback ??= isoFri;
        }
    }
    return firstFallback;
}
