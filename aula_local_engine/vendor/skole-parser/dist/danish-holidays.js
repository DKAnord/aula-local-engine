import { addDaysIso, diffDaysIso, parseIsoParts } from "./iso-date.js";
const FIXED_DANISH_SCHOOL_HOLIDAYS = {
    "01-01": "Nytårsdag",
    "06-05": "Grundlovsdag",
    "12-24": "Juleaftensdag",
    "12-25": "1. juledag",
    "12-26": "2. juledag",
    "12-31": "Nytårsaftensdag",
};
const MOVABLE_HOLIDAY_CACHE = new Map();
const pad2 = (n) => String(n).padStart(2, "0");
/** Computes Gregorian Easter Sunday (`YYYY-MM-DD`) via the Meeus/Jones/Butcher algorithm. */
export function computeGregorianEasterIso(year) {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return `${year}-${pad2(month)}-${pad2(day)}`;
}
function getMovableDanishHolidays(year) {
    const cached = MOVABLE_HOLIDAY_CACHE.get(year);
    if (cached)
        return cached;
    const easter = computeGregorianEasterIso(year);
    const map = new Map([
        [addDaysIso(easter, -3), "Skærtorsdag"],
        [addDaysIso(easter, -2), "Langfredag"],
        [easter, "Påskedag"],
        [addDaysIso(easter, 1), "2. påskedag"],
        [addDaysIso(easter, 39), "Kristi Himmelfartsdag"],
        [addDaysIso(easter, 49), "Pinsedag"],
        [addDaysIso(easter, 50), "2. pinsedag"],
    ]);
    MOVABLE_HOLIDAY_CACHE.set(year, map);
    return map;
}
/**
 * Returns the Danish public/school holiday name for a `YYYY-MM-DD` date, or `null`.
 * Covers nationwide Danish school-closed holidays: Nytårsdag, Skærtorsdag, Langfredag,
 * Påskedag, 2. påskedag, Kristi Himmelfartsdag, Pinsedag, 2. pinsedag, Grundlovsdag,
 * Juleaftensdag, 1./2. juledag, and Nytårsaftensdag.
 */
export function getDanishSchoolHolidayName(isoDate) {
    const parts = parseIsoParts(isoDate);
    if (!parts)
        return null;
    const normalized = `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}`;
    const mmdd = normalized.slice(5);
    const fixed = FIXED_DANISH_SCHOOL_HOLIDAYS[mmdd];
    if (fixed)
        return fixed;
    return getMovableDanishHolidays(parts.year).get(normalized) ?? null;
}
/** Returns true when `isoDate` is a nationwide Danish public or school-closed holiday. */
export function isDanishSchoolHoliday(isoDate) {
    return getDanishSchoolHolidayName(isoDate) !== null;
}
/** Expands an inclusive `[startIso, endIso]` date span into daily ISO strings (bounded by `maxDays`). */
export function expandIsoDateRange(startIso, endIso, maxDays = 60) {
    if (!parseIsoParts(startIso))
        return [];
    if (!parseIsoParts(endIso) || endIso <= startIso)
        return [startIso];
    const span = Math.min(Math.max(0, maxDays - 1), diffDaysIso(endIso, startIso));
    const out = [];
    for (let i = 0; i <= span; i += 1) {
        out.push(addDaysIso(startIso, i));
    }
    return out;
}
const UTC_MIDNIGHT_RE = /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.0+)?Z$/i;
const UTC_END_OF_DAY_RE = /^(\d{4}-\d{2}-\d{2})T23:59(?::\d{2}(?:\.\d+)?)?Z$/i;
const FLOATING_MIDNIGHT_RE = /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.0+)?$/;
/**
 * Expands a calendar event span (`startRaw`..`endRaw`) into inclusive local ISO dates,
 * handling UTC `T00:00:00Z..T23:59:59Z` all-day encodings and exclusive `00:00` end times.
 */
export function expandCalendarSpanIsoDates(startRaw, endRaw, startIso, endIso, endTimeHHMM, maxDays = 60) {
    if (!parseIsoParts(startIso))
        return [];
    const sTrim = startRaw.trim();
    const eTrim = (endRaw ?? "").trim();
    if (!eTrim)
        return [startIso];
    const utcStart = UTC_MIDNIGHT_RE.exec(sTrim);
    if (utcStart?.[1]) {
        const utcEndMidnight = UTC_MIDNIGHT_RE.exec(eTrim);
        if (utcEndMidnight?.[1]) {
            const inclusiveEnd = utcEndMidnight[1] > utcStart[1]
                ? addDaysIso(utcEndMidnight[1], -1)
                : utcStart[1];
            return expandIsoDateRange(utcStart[1], inclusiveEnd, maxDays);
        }
        const utcEndEod = UTC_END_OF_DAY_RE.exec(eTrim);
        if (utcEndEod?.[1]) {
            return expandIsoDateRange(utcStart[1], utcEndEod[1], maxDays);
        }
    }
    if (!endIso || !parseIsoParts(endIso) || endIso <= startIso) {
        return [startIso];
    }
    const floatMid = FLOATING_MIDNIGHT_RE.exec(eTrim);
    if (floatMid?.[1] && floatMid[1] > startIso) {
        return expandIsoDateRange(startIso, addDaysIso(floatMid[1], -1), maxDays);
    }
    if (endTimeHHMM === "00:00" && endIso > startIso) {
        return expandIsoDateRange(startIso, addDaysIso(endIso, -1), maxDays);
    }
    return expandIsoDateRange(startIso, endIso, maxDays);
}
