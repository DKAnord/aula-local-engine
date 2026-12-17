import { addDaysIso, diffDaysIso, extractExplicitDates, parseDanishDate, } from "./danish-date.js";
import { expandIsoDateRange } from "./danish-holidays.js";
import { getIsoWeekForDate, isDayOffText } from "./skema-rules.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
export const GENERELT_HEADING_RE = ubRegExp(String.raw `^(?:\d{4}-\d{2}-\d{2}(?:\s+kl\.?\s*\d{1,2}[:.]\d{2}(?:\s*[-–]\s*\d{1,2}[:.]\d{2})?)?\s*·\s*)?generelt\s+om\s+ugen${UB_END}`, "i");
export const DAY_HEADER_LINE_RE = /^(?:(mandag|tirsdag|onsdag|torsdag|fredag)\s*(?:d\.?\s*\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?\.?)?|(\d{4}-\d{2}-\d{2}))(?:\s+kl\.?\s*\d{1,2}[:.]\d{2}(?:\s*[-–]\s*\d{1,2}[:.]\d{2})?)?(?:\s*[·:-]\s*(.*))?$/i;
const WEEKDAY_TOKEN_RE = wordWrap("mandag|tirsdag|onsdag|torsdag|fredag", "gi");
const WEEKDAY_SINGLE_RE = wordWrap("mandag|tirsdag|onsdag|torsdag|fredag");
const UGE_NUM_RE = ubRegExp(String.raw `${UB_START}uge\s*(\d{1,2})${UB_END}`, "i");
const NEXT_WEEK_RE = wordWrap("næste\\s+uge");
const CALENDAR_SECTION_HEAD_RE = ubRegExp(String.raw `^(?:til\s+kalenderen|klassens\s+kalender)${UB_END}`, "i");
/** Returns the UTC Monday (`YYYY-MM-DD`) of a valid ISO week, returning `null` for non-existent weeks (e.g. `2027-W53`). */
export function getMondayOfIsoWeekUtc(isoWeek) {
    const m = /^(\d{4})-W(\d{2})$/.exec(isoWeek);
    if (!m?.[1] || !m[2])
        return null;
    const weekNum = Number(m[2]);
    if (weekNum < 1 || weekNum > 53)
        return null;
    const jan4 = new Date(Date.UTC(Number(m[1]), 0, 4));
    const jan4Dow = jan4.getUTCDay() || 7;
    const week1Mon = new Date(jan4.getTime() - (jan4Dow - 1) * 86_400_000);
    const target = new Date(week1Mon.getTime() + (weekNum - 1) * 7 * 86_400_000);
    const iso = target.toISOString().slice(0, 10);
    return getIsoWeekForDate(iso) === isoWeek ? iso : null;
}
/** Resolves `"uge N"` / `"næste uge"` references relative to `baseIsoWeek`, supporting 53-week ISO years and Dec→Jan rollovers. */
export function resolveScopedIsoWeek(seg, baseIsoWeek, allowNextShift) {
    const m = UGE_NUM_RE.exec(seg);
    if (m?.[1]) {
        const weekNum = Number(m[1]);
        if (weekNum >= 1 && weekNum <= 53) {
            const padded = String(weekNum).padStart(2, "0");
            const baseYear = Number(baseIsoWeek.slice(0, 4));
            const baseMon = getMondayOfIsoWeekUtc(baseIsoWeek);
            if (baseMon && Number.isFinite(baseYear)) {
                let bestCand = null;
                let bestAbs = Number.POSITIVE_INFINITY;
                let bestDiff = 0;
                for (const y of [baseYear - 1, baseYear, baseYear + 1]) {
                    const cand = `${y}-W${padded}`;
                    const candMon = getMondayOfIsoWeekUtc(cand);
                    if (!candMon)
                        continue;
                    const diff = diffDaysIso(candMon, baseMon);
                    if (diff >= -21 && diff <= 240)
                        return cand;
                    const abs = Math.abs(diff);
                    if (abs < bestAbs || (abs === bestAbs && diff >= 0 && bestDiff < 0)) {
                        bestAbs = abs;
                        bestDiff = diff;
                        bestCand = cand;
                    }
                }
                if (bestCand)
                    return bestCand;
            }
            return `${baseIsoWeek.slice(0, 4)}-W${padded}`;
        }
    }
    if (allowNextShift && NEXT_WEEK_RE.test(seg)) {
        const mon = getMondayOfIsoWeekUtc(baseIsoWeek);
        if (mon)
            return getIsoWeekForDate(addDaysIso(mon, 7)) ?? baseIsoWeek;
    }
    return baseIsoWeek;
}
/** Splits ugeplan sections into weekly intro bodies ("Generelt om ugen") and daily content. */
export function partitionUgeplanSections(sections, plainText) {
    const introBodies = [];
    const dailySections = [];
    if (sections.length > 0) {
        for (const sec of sections) {
            if (GENERELT_HEADING_RE.test(sec.heading.trim())) {
                if (sec.body.trim())
                    introBodies.push(sec.body.trim());
            }
            else {
                dailySections.push(sec);
            }
        }
    }
    else if (plainText.trim()) {
        dailySections.push({ heading: "Ugeplan", body: plainText.trim() });
    }
    const allMeaningfulText = [
        ...introBodies,
        ...dailySections.map((s) => [s.heading.replace(GENERELT_HEADING_RE, "").trim(), s.body]
            .filter(Boolean)
            .join("\n")),
    ]
        .filter(Boolean)
        .join("\n");
    return { introBodies, dailySections, allMeaningfulText };
}
/** True when one or more weekly plan docs cover >=2 days with substantive daily content. */
export function hasSubstantiveDailyContent(docs) {
    const planDocs = docs.filter((d) => d.provider !== "Huskelisten" && d.provider !== "EasyIQ Opgaver");
    if (planDocs.length === 0)
        return false;
    const dayKeys = new Set();
    const proseWeekdays = new Set();
    let contentChars = 0;
    for (const doc of planDocs) {
        const monday = getMondayOfIsoWeekUtc(doc.isoWeek) ??
            new Date().toISOString().slice(0, 10);
        const { dailySections } = partitionUgeplanSections(doc.sections, doc.plainText);
        for (const sec of dailySections) {
            const head = sec.heading.trim();
            const body = sec.body.trim();
            if (CALENDAR_SECTION_HEAD_RE.test(head))
                continue;
            if (body)
                contentChars += body.length;
            const headDate = extractExplicitDates(head, monday)[0];
            const headDow = WEEKDAY_SINGLE_RE.exec(head);
            if (headDate && getIsoWeekForDate(headDate) === doc.isoWeek && body) {
                dayKeys.add(headDate);
            }
            else if (headDow?.[0] && body) {
                dayKeys.add(headDow[0].toLowerCase());
            }
            let activeLineDay = null;
            for (const rawLine of body.split(/\r?\n/)) {
                const line = rawLine.trim();
                if (!line || GENERELT_HEADING_RE.test(line)) {
                    activeLineDay = null;
                    continue;
                }
                const m = DAY_HEADER_LINE_RE.exec(line);
                if (m) {
                    const exp = extractExplicitDates(line, monday)[0];
                    const tok = exp && getIsoWeekForDate(exp) === doc.isoWeek
                        ? exp
                        : (m[1]?.toLowerCase() ?? m[2] ?? null);
                    if (tok) {
                        activeLineDay = tok;
                        if (m[3]?.trim())
                            dayKeys.add(tok);
                    }
                    continue;
                }
                if (activeLineDay && line.length >= 3)
                    dayKeys.add(activeLineDay);
                for (const wd of line.matchAll(WEEKDAY_TOKEN_RE)) {
                    if (wd[0])
                        proseWeekdays.add(wd[0].toLowerCase());
                }
            }
        }
    }
    return ((dayKeys.size >= 2 && contentChars >= 45) ||
        (proseWeekdays.size >= 3 && contentChars >= 60));
}
const DATE_ATOM = String.raw `(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?|\d{1,2}\.?\s+(?:januar|jan|februar|feb|marts|mar|april|apr|maj|juni|jun|juli|jul|august|aug|september|sept|sep|oktober|okt|november|nov|december|dec)\.?(?:\s+\d{4})?)`;
const DAY_OFF_DATE_RANGE_RE = new RegExp(String.raw `(?:(?:man|tirs|ons|tors|fre|lør|søn)dag\s+)?(?:d\.?\s*)?(${DATE_ATOM})\s*(?:[-–—]|til(?:\s+og\s+med)?|t\.?o\.?m\.?)\s*(?:(?:man|tirs|ons|tors|fre|lør|søn)dag\s+)?(?:d\.?\s*)?(${DATE_ATOM})`, "giu");
const DAY_OFF_CLAUSE_SPLIT_RE = ubRegExp(String.raw `(?:;\s*|,\s*(?:men|derefter|herefter|mens|og\s+så)${UB_END})`, "i");
const DAY_OFF_WEEKDAY_RE = wordWrap("mandag|tirsdag|onsdag|torsdag|fredag", "gi");
const DAY_OFF_UGE_RE = ubRegExp(String.raw `${UB_START}uge\s*\d{1,2}${UB_END}`, "gi");
export const LEADING_HEADING_DATE_RE = /^(?:\d{4}-\d{2}-\d{2}|(?:mandag|tirsdag|onsdag|torsdag|fredag)\s+(?:d\.?\s*)?\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?\.?)(?:\s+kl\.?\s*\d{1,2}[:.]\d{2}(?:\s*[-–]\s*\d{1,2}[:.]\d{2})?)?\s*[·:-]?\s*/i;
/** Resolves single dates, date ranges, weekday lists, or week spans from a Danish day-off sentence. */
export function resolveDayOffDatesForSegment(params) {
    const { seg, anchorToday, weekStartIso, baseIsoWeek, targetWeek, allowNextShift, activeDay, } = params;
    const parts = seg
        .split(DAY_OFF_CLAUSE_SPLIT_RE)
        .map((s) => s.trim())
        .filter(Boolean);
    const offClauses = parts.filter((c) => isDayOffText(c));
    const scopes = offClauses.length > 0 ? offClauses : [seg];
    const dates = new Set();
    for (const scope of scopes) {
        let hadRange = false;
        for (const m of scope.matchAll(DAY_OFF_DATE_RANGE_RE)) {
            const pair = extractExplicitDates(m[0], anchorToday);
            if (pair.length >= 2 && pair[0] && pair[1] && pair[1] >= pair[0]) {
                if (diffDaysIso(pair[1], pair[0]) <= 45) {
                    hadRange = true;
                    for (const d of expandIsoDateRange(pair[0], pair[1], 46))
                        dates.add(d);
                }
            }
        }
        if (hadRange)
            continue;
        const explicit = extractExplicitDates(scope, anchorToday);
        if (explicit.length > 0) {
            for (const d of explicit)
                dates.add(d);
            continue;
        }
        const targetMon = getMondayOfIsoWeekUtc(targetWeek) ?? weekStartIso;
        const wds = [...scope.matchAll(DAY_OFF_WEEKDAY_RE)].map((m) => m[0]);
        if (wds.length > 0) {
            for (const wd of wds) {
                const d = parseDanishDate(wd, anchorToday, targetMon);
                if (d)
                    dates.add(d);
            }
            continue;
        }
        const parsed = parseDanishDate(scope, anchorToday, weekStartIso);
        if (parsed) {
            dates.add(parsed);
            continue;
        }
        if (activeDay) {
            dates.add(activeDay);
            continue;
        }
        const weekMentions = [...scope.matchAll(DAY_OFF_UGE_RE)].map((m) => resolveScopedIsoWeek(m[0], baseIsoWeek, allowNextShift));
        const weeks = weekMentions.length > 0 ? weekMentions : [targetWeek];
        for (const wk of weeks) {
            const mon = getMondayOfIsoWeekUtc(wk);
            if (mon) {
                for (let i = 0; i < 5; i += 1)
                    dates.add(addDaysIso(mon, i));
            }
        }
    }
    return [...dates];
}
