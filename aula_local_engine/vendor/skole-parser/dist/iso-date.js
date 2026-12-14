import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
const MS_PER_DAY = 86_400_000;
const NULL_TOKENS = new Set([
    "",
    "null",
    "none",
    "n/a",
    "ikke angivet",
    "ukendt",
]);
const pad2 = (n) => String(n).padStart(2, "0");
const formatIso = (year, month, day) => `${year}-${pad2(month)}-${pad2(day)}`;
/** Parses a strict `YYYY-MM-DD` UTC calendar date into year/month/day parts. */
export function parseIsoParts(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
    if (!m?.[1] || !m[2] || !m[3])
        return null;
    const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (month < 1 || month > 12 || day < 1 || day > 31)
        return null;
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCFullYear() !== year ||
        d.getUTCMonth() !== month - 1 ||
        d.getUTCDate() !== day) {
        return null;
    }
    return { year, month, day };
}
/** Normalizes empty or sentinel null strings (`"null"`, `"none"`, `"ikke angivet"`) to `null`. */
export function coerceNullString(val) {
    if (val === null || val === undefined)
        return null;
    const trimmed = String(val).trim();
    return NULL_TOKENS.has(trimmed.toLowerCase()) ? null : trimmed;
}
/** Pure UTC calendar date addition by `days` days. */
export function addDaysIso(isoDate, days) {
    const parts = parseIsoParts(isoDate);
    if (!parts)
        throw new Error(`Invalid ISO date: ${isoDate}`);
    const d = new Date(Date.UTC(parts.year, parts.month - 1, parts.day) + days * MS_PER_DAY);
    return formatIso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}
/** Pure UTC calendar difference `(aIso - bIso)` in whole days. */
export function diffDaysIso(aIso, bIso) {
    const a = parseIsoParts(aIso);
    const b = parseIsoParts(bIso);
    if (!a || !b) {
        throw new Error(`Invalid ISO date comparison: ${aIso} vs ${bIso}`);
    }
    return Math.round((Date.UTC(a.year, a.month - 1, a.day) -
        Date.UTC(b.year, b.month - 1, b.day)) /
        MS_PER_DAY);
}
/** Resolves a Danish day/month (and optional year) against the active school year around `todayIso`. */
export function resolveSchoolYearDate(month, day, todayIso, explicitYear) {
    if (month < 1 || month > 12 || day < 1 || day > 31)
        return null;
    const today = parseIsoParts(todayIso);
    if (!today)
        return null;
    if (explicitYear !== undefined) {
        const year = explicitYear < 100 ? 2000 + explicitYear : explicitYear;
        const candidate = formatIso(year, month, day);
        return parseIsoParts(candidate) ? candidate : null;
    }
    const todayMs = Date.UTC(today.year, today.month - 1, today.day);
    const baseMs = Date.UTC(today.year, month - 1, day);
    const approxDiffDays = Math.round((baseMs - todayMs) / MS_PER_DAY);
    let targetYear = today.year;
    if (approxDiffDays < -105)
        targetYear += 1;
    else if (approxDiffDays > 300)
        targetYear -= 1;
    const resolved = formatIso(targetYear, month, day);
    return parseIsoParts(resolved) ? resolved : null;
}
const ORDINAL_WORD_MAP = {
    første: 1,
    forste: 1,
    "1.": 1,
    anden: 2,
    "2.": 2,
    tredje: 3,
    "3.": 3,
    fjerde: 4,
    "4.": 4,
    sidste: "last",
};
export const DOW_MON0_MAP = {
    mandag: 0,
    tirsdag: 1,
    onsdag: 2,
    torsdag: 3,
    fredag: 4,
    lørdag: 5,
    lordag: 5,
    søndag: 6,
    sondag: 6,
};
export const ORD_MONTH_MAP = {
    jan: 1,
    januar: 1,
    feb: 2,
    februar: 2,
    mar: 3,
    marts: 3,
    apr: 4,
    april: 4,
    maj: 5,
    jun: 6,
    juni: 6,
    jul: 7,
    juli: 7,
    aug: 8,
    august: 8,
    sep: 9,
    sept: 9,
    september: 9,
    okt: 10,
    oktober: 10,
    nov: 11,
    november: 11,
    dec: 12,
    december: 12,
};
const MONTHLY_ORDINAL_WEEKDAY_RE = ubRegExp(String.raw `${UB_START}(?:den\s+)?(første|forste|anden|tredje|fjerde|sidste|[1-4]\.)\s+(mandag|tirsdag|onsdag|torsdag|fredag|lørdag|lordag|søndag|sondag)\s+i\s+(?:(hver|denne|næste|naeste)\s+(?:måned(?:en)?|mdr\.?)|(måneden)|(januar|jan|februar|feb|marts|mar|april|apr|maj|juni|jun|juli|jul|august|aug|september|sept|sep|oktober|okt|november|nov|december|dec)\.?(?:\s+(\d{4}))?)${UB_END}`, "i");
const MONTHLY_GENITIVE_ORDINAL_RE = ubRegExp(String.raw `${UB_START}(?:(?:(hver|denne|næste|naeste)\s+)?måneds|månedens)\s+(første|forste|anden|tredje|fjerde|sidste|[1-4]\.)\s+(mandag|tirsdag|onsdag|torsdag|fredag|lørdag|lordag|søndag|sondag)${UB_END}`, "i");
function matchMonthlyOrdinal(text) {
    const m = MONTHLY_ORDINAL_WEEKDAY_RE.exec(text);
    if (m?.[1] && m[2]) {
        return {
            ordinalRaw: m[1],
            weekdayRaw: m[2],
            rel: m[3]?.toLowerCase(),
            recurringThisMonth: Boolean(m[4]),
            monthWord: m[5],
            yearRaw: m[6],
            phrase: m[0],
        };
    }
    const g = MONTHLY_GENITIVE_ORDINAL_RE.exec(text);
    if (g?.[2] && g[3]) {
        const rel = g[1]?.toLowerCase();
        return {
            ordinalRaw: g[2],
            weekdayRaw: g[3],
            rel,
            recurringThisMonth: !rel,
            phrase: g[0],
        };
    }
    return null;
}
function resolveNthWeekdayInMonth(year, month, dowMon0, ordinal) {
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    if (ordinal === "last") {
        const lastDow = (new Date(Date.UTC(year, month, 0)).getUTCDay() + 6) % 7;
        const day = daysInMonth - ((lastDow - dowMon0 + 7) % 7);
        const iso = formatIso(year, month, day);
        return parseIsoParts(iso) ? iso : null;
    }
    const firstDow = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
    const day = 1 + ((dowMon0 - firstDow + 7) % 7) + (ordinal - 1) * 7;
    if (day > daysInMonth)
        return null;
    const iso = formatIso(year, month, day);
    return parseIsoParts(iso) ? iso : null;
}
function resolveMonthlyOrdinalMatch(parsed, todayIso, options) {
    const ordinal = ORDINAL_WORD_MAP[parsed.ordinalRaw.toLowerCase()];
    const dowMon0 = DOW_MON0_MAP[parsed.weekdayRaw.toLowerCase()];
    if (ordinal === undefined || dowMon0 === undefined)
        return null;
    if (parsed.rel === "hver" || parsed.recurringThisMonth) {
        const refIso = options?.recurringRefToday ?? options?.rollForwardToday ?? todayIso;
        const ref = parseIsoParts(refIso);
        if (!ref)
            return null;
        const thisMonth = resolveNthWeekdayInMonth(ref.year, ref.month, dowMon0, ordinal);
        if (thisMonth && thisMonth >= refIso)
            return thisMonth;
        const nextYear = ref.month === 12 ? ref.year + 1 : ref.year;
        const nextMonth = ref.month === 12 ? 1 : ref.month + 1;
        return resolveNthWeekdayInMonth(nextYear, nextMonth, dowMon0, ordinal);
    }
    if (parsed.rel === "denne") {
        const today = parseIsoParts(todayIso);
        return today
            ? resolveNthWeekdayInMonth(today.year, today.month, dowMon0, ordinal)
            : null;
    }
    if (parsed.rel === "næste" || parsed.rel === "naeste") {
        const today = parseIsoParts(todayIso);
        if (!today)
            return null;
        const nextYear = today.month === 12 ? today.year + 1 : today.year;
        const nextMonth = today.month === 12 ? 1 : today.month + 1;
        return resolveNthWeekdayInMonth(nextYear, nextMonth, dowMon0, ordinal);
    }
    if (parsed.monthWord) {
        const monthNum = ORD_MONTH_MAP[parsed.monthWord.toLowerCase()];
        if (!monthNum)
            return null;
        let targetYear;
        if (parsed.yearRaw) {
            const y = Number(parsed.yearRaw);
            targetYear = y < 100 ? 2000 + y : y;
        }
        else {
            const schoolRef = resolveSchoolYearDate(monthNum, 15, todayIso);
            targetYear = schoolRef ? parseIsoParts(schoolRef)?.year : undefined;
        }
        return targetYear
            ? resolveNthWeekdayInMonth(targetYear, monthNum, dowMon0, ordinal)
            : null;
    }
    return null;
}
/** Resolves Danish monthly ordinal weekday phrases ("sidste fredag i hver måned", "den første onsdag i måneden", "hver måneds fjerde fredag", "sidste fredag i januar"). */
export function resolveMonthlyOrdinalWeekday(text, todayIso, options) {
    const m = matchMonthlyOrdinal(text);
    return m ? resolveMonthlyOrdinalMatch(m, todayIso, options) : null;
}
/** Resolves only recurring monthly ordinal weekday phrases ("i hver måned" / "i måneden" / "hver måneds ...") to their next occurrence on or after `todayIso`. */
export function resolveRecurringMonthlyWeekday(text, todayIso) {
    const m = matchMonthlyOrdinal(text);
    if (!m || (m.rel !== "hver" && !m.recurringThisMonth))
        return null;
    return resolveMonthlyOrdinalMatch(m, todayIso, {
        recurringRefToday: todayIso,
    });
}
/** Returns the normalized monthly ordinal weekday phrase if present (e.g. "sidste fredag i hver måned"). */
export function extractMonthlyOrdinalPhrase(text) {
    const m = matchMonthlyOrdinal(text);
    if (!m)
        return null;
    return m.phrase
        .replace(/^den\s+/i, "")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
}
const ISO_TOMORROW_WORD_RE = wordWrap("i\\s+morgen");
/** Honors "i morgen" (including Sunday rollover on "i morgen mandag") when tomorrow matches the mentioned weekday. */
export function resolveTomorrowWithOptionalWeekday(lowerText, todayIso, weekdayToken, targetMonDow) {
    if (!ISO_TOMORROW_WORD_RE.test(lowerText))
        return null;
    const tomorrowIso = addDaysIso(todayIso, 1);
    if (!weekdayToken)
        return tomorrowIso;
    if (targetMonDow === undefined)
        return null;
    const parts = parseIsoParts(tomorrowIso);
    if (!parts)
        return null;
    const tomorrowMonDow = (new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay() +
        6) %
        7;
    return tomorrowMonDow === targetMonDow ? tomorrowIso : null;
}
