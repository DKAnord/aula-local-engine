import { fixDanishOcrDiacritics } from "./ocr-danish-repair.js";
import { extractPlaceFromText, findTimeExpressionWithGuard, isAllCapsHeading, normalizePosterCase, sanitizeLlmTimePlaceWithGuard, } from "./ocr-place-time.js";
import { UB_END, UB_START, ubRegExp } from "./unicode-boundary.js";
export { extractPlaceFromText, isAllCapsHeading, normalizePosterCase };
const MONTH_TOK = "januar|jan|februar|feb|marts|mar|april|apr|maj|juni|jun|juli|jul|august|aug|september|sept|sep|oktober|okt|november|nov|december|dec";
const WEEKDAY_TOK = "mandag|tirsdag|onsdag|torsdag|fredag|lørdag|lordag|søndag|sondag";
const LINE_WRAP_HYPHEN_RE = /([A-Za-zÆØÅæøå]{2,})-[ \t]*\n[ \t]*([a-zæøå]+)/g;
const UNICODE_BULLET_RE = /^[ \t]*[|¦│┃]*[ \t]*[▪▫‣⁃◦●○■□❖➤]+[ \t]*(?=\S)/;
const EDGE_PIPE_RE = /^[ \t]*[|¦│┃]+[ \t]*|[ \t]*[|¦│┃]+[ \t]*$/g;
const INLINE_PIPE_RE = ubRegExp(String.raw `[ \t]*[|¦│┃]+[ \t]*(?!(?:publiceret|afsendt)${UB_END})`, "gi");
const EMPTY_ARTIFACT_LINE_RE = /^[ \t]*[-*•·|¦│┃]+[ \t]*$/;
const KL_TIME_RE = ubRegExp(String.raw `${UB_START}(kl\.?\s*)([0-9OoIl]{1,2})([:.])([0-9OoIl]{2})(?:\s*([-–])\s*([0-9OoIl]{1,2})(?:([:.])([0-9OoIl]{2}))?)?(?=$|[^\p{L}\d])`, "gi");
const KL_HOUR_RANGE_RE = ubRegExp(String.raw `${UB_START}(kl\.?\s*)([0-9OoIl]{1,2})(\s*[-–]\s*)([0-9OoIl]{1,2})(?!\s*[:.\d])(?=$|[^\p{L}\d])`, "gi");
const BARE_TIME_RE = ubRegExp(String.raw `${UB_START}([0-9OoIl]{1,2}):([0-9OoIl]{2})(?:\s*([-–])\s*([0-9OoIl]{1,2}):([0-9OoIl]{2}))?${UB_END}`, "g");
const BARE_DOT_TIME_RANGE_RE = /(?<![\d.])([0-9OoIl]{1,2})\.([0-9OoIl]{2})(\s*[-–]\s*)([0-9OoIl]{1,2})\.([0-9OoIl]{2})(?![\d./])/g;
const ISO_DATE_RE = ubRegExp(`${UB_START}(2[0O][0-9OoIl]{2})-([0-9OoIl]{2})-([0-9OoIl]{2})${UB_END}`, "g");
const PREFIXED_DATE_RE = ubRegExp(String.raw `${UB_START}((?:d\.?|den|dato|${WEEKDAY_TOK})(?:\s+d\.?)?\s*)([0-9OoIl]{1,2})([./])([0-9OoIl]{1,2})(?:\3([0-9OoIl]{2}(?:[0-9OoIl]{2})?))?(?=$|[^\p{L}\d])`, "gi");
const SLASH_DATE_RE = /(^|[^\wÆØÅæøå/])([0-9OoIl]{1,2})\/([0-9OoIl]{1,2})(?:\/([0-9OoIl]{2}(?:[0-9OoIl]{2})?))?(?=$|[^\wÆØÅæøå/])/g;
const MONTH_DATE_RE = ubRegExp(String.raw `((?:${UB_START}d\.?\s*)?)([0-9OoIl]{1,2})(\.?)(\s+(?:${MONTH_TOK}))${UB_END}(?:(\.?\s+)([0-9OoIl]{4}))?`, "gi");
const DOT_TIME_SKIP_PREFIX_RE = ubRegExp(String.raw `${UB_START}(?:d\.?|den|dato|uge)\s*$`, "i");
const DOT_TIME_KL_PREFIX_RE = ubRegExp(String.raw `[|¦│┃]\s*$|${UB_START}(?:kl\.?|tid(?:spunkt)?|mødetid)\s*$`, "i");
const POSTER_JULE_UPPER_RE = ubRegExp(`${UB_START}1(ULE[A-ZÆØÅa-zæøå]+)${UB_END}`, "g");
const POSTER_JULE_LOWER_RE = ubRegExp(`${UB_START}1(ule[a-zæøå]+)${UB_END}`, "g");
const POSTER_TII_RE = ubRegExp(String.raw `${UB_START}TII\.?(?=\s+[A-ZÆØÅa-zæøå0-9])`, "g");
const KL_NEWLINE_RE = ubRegExp(String.raw `${UB_START}(kl\.?)[ \t]*\n[ \t]*(?=[0-9OoIl]{1,2}[.:][0-9OoIl]{2}|\d{1,2}\s*[-–])`, "gi");
const mapDigits = (s) => s.replace(/[Oo]/g, "0").replace(/[Il]/g, "1");
const validDm = (d, m) => Number(d) >= 1 && Number(d) <= 31 && Number(m) >= 1 && Number(m) <= 12;
const validYear = (y) => !y ||
    /^\d{2}$/.test(y) ||
    (y.length === 4 && Number(y) >= 1900 && Number(y) <= 2100);
const fmtClock = (hRaw, sep, mRaw, colon) => {
    const [h, m] = [mapDigits(hRaw), mapDigits(mRaw)];
    return Number(h) <= 24 && Number(m) <= 59
        ? `${h}${colon ? ":" : sep}${m}`
        : null;
};
/** Validates bare dot-separated HH.MM-HH.MM clock ranges while rejecting date ranges like d. 4.12-6.12. */
export function isPlausibleDotTimeRange(h1Raw, m1Raw, h2Raw, m2Raw, before, after) {
    const [h1s, m1s, h2s, m2s] = [
        mapDigits(h1Raw),
        mapDigits(m1Raw),
        mapDigits(h2Raw),
        mapDigits(m2Raw),
    ];
    if (!/^\d{1,2}$/.test(h1s) ||
        !/^\d{2}$/.test(m1s) ||
        !/^\d{1,2}$/.test(h2s) ||
        !/^\d{2}$/.test(m2s)) {
        return false;
    }
    const [h1, m1, h2, m2] = [Number(h1s), Number(m1s), Number(h2s), Number(m2s)];
    if (h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59)
        return false;
    if (DOT_TIME_SKIP_PREFIX_RE.test(before))
        return false;
    if (/^\s*[./]\d/.test(after))
        return false;
    if (m1 === 0 || m2 === 0 || m1 > 12 || m2 > 12)
        return true;
    if (DOT_TIME_KL_PREFIX_RE.test(before) || /^\s*[|¦│┃]/.test(after))
        return true;
    return (m1 % 5 === 0 &&
        m2 % 5 === 0 &&
        (h1s.length === 2 || h2s.length === 2) &&
        m1 !== m2);
}
const fmtDate = (dRaw, sep, mRaw, yRaw) => {
    const [d, m, y] = [
        mapDigits(dRaw),
        mapDigits(mRaw),
        yRaw ? mapDigits(yRaw) : undefined,
    ];
    return validDm(d, m) && validYear(y)
        ? `${d}${sep}${m}${y ? `${sep}${y}` : ""}`
        : null;
};
function rep(text, re, fn) {
    return text.replace(re, (match, ...args) => fn(match, args.slice(0, -2).map((v) => (typeof v === "string" ? v : undefined))) ?? match);
}
function fixOcrTimes(text) {
    const withKl = rep(text, KL_TIME_RE, (_m, g) => {
        const [prefix = "", h1 = "", sep1 = ":", m1 = "", dash, h2, sep2, m2] = g;
        const colon = /[OoIl]/.test(`${h1}${m1}${h2 ?? ""}${m2 ?? ""}`);
        const t1 = fmtClock(h1, sep1, m1, colon);
        if (!t1)
            return null;
        if (!h2 || !dash)
            return `${prefix}${t1}`;
        if (m2) {
            const t2 = fmtClock(h2, sep2 ?? ":", m2, colon);
            return t2 ? `${prefix}${t1}${dash}${t2}` : null;
        }
        const h2n = mapDigits(h2);
        return Number(h2n) <= 24 ? `${prefix}${t1}${dash}${h2n}` : null;
    });
    const withRange = rep(withKl, KL_HOUR_RANGE_RE, (_m, g) => {
        const [h1, h2] = [mapDigits(g[1] ?? ""), mapDigits(g[3] ?? "")];
        return Number(h1) <= 24 && Number(h2) <= 24
            ? `${g[0] ?? ""}${h1}${g[2] ?? "-"}${h2}`
            : null;
    });
    const withBareColon = rep(withRange, BARE_TIME_RE, (m, g) => {
        if (!/\d/.test(m))
            return null;
        const t1 = fmtClock(g[0] ?? "", ":", g[1] ?? "", true);
        if (!t1)
            return null;
        if (!g[2] || !g[3] || !g[4])
            return t1;
        const t2 = fmtClock(g[3], ":", g[4], true);
        return t2 ? `${t1}${g[2]}${t2}` : null;
    });
    return withBareColon.replace(BARE_DOT_TIME_RANGE_RE, (match, h1, m1, dash, h2, m2, offset, full) => {
        if (!/\d/.test(match))
            return match;
        const before = full.slice(Math.max(0, offset - 12), offset);
        const after = full.slice(offset + match.length, offset + match.length + 6);
        if (!isPlausibleDotTimeRange(h1, m1, h2, m2, before, after))
            return match;
        if (!/[OoIl]/.test(`${h1}${m1}${h2}${m2}`))
            return match;
        const t1 = fmtClock(h1, ".", m1, true);
        const t2 = fmtClock(h2, ".", m2, true);
        return t1 && t2 ? `${t1}${dash}${t2}` : match;
    });
}
function fixPosterDigitSwaps(text) {
    return fixDanishOcrDiacritics(text)
        .replace(POSTER_JULE_UPPER_RE, "J$1")
        .replace(POSTER_JULE_LOWER_RE, "j$1")
        .replace(/(^|\s)0([Gg])(?=\s|$)/gm, (_, ws, g) => `${ws}${g === "G" ? "O" : "o"}${g}`)
        .replace(POSTER_TII_RE, "TIL");
}
function fixOcrDates(text) {
    const withIso = rep(text, ISO_DATE_RE, (_m, g) => {
        const [y = "", m = "", d = ""] = g.map((v) => mapDigits(v ?? ""));
        return validYear(y) && validDm(d, m) ? `${y}-${m}-${d}` : null;
    });
    const withPrefixed = rep(withIso, PREFIXED_DATE_RE, (_m, g) => {
        const fmt = fmtDate(g[1] ?? "", g[2] ?? "/", g[3] ?? "", g[4]);
        return fmt ? `${g[0] ?? ""}${fmt}` : null;
    });
    const withSlash = rep(withPrefixed, SLASH_DATE_RE, (_m, g) => {
        if (!/\d/.test(`${g[1] ?? ""}${g[2] ?? ""}${g[3] ?? ""}`))
            return null;
        const fmt = fmtDate(g[1] ?? "", "/", g[2] ?? "", g[3]);
        return fmt ? `${g[0] ?? ""}${fmt}` : null;
    });
    return rep(withSlash, MONTH_DATE_RE, (_m, g) => {
        const [dPrefix = "", dRaw = "", dot = "", monthGap = "", yGap, yRaw] = g;
        if (!dPrefix && !dot && !/\d/.test(dRaw))
            return null;
        const [d, y] = [mapDigits(dRaw), yRaw ? mapDigits(yRaw) : undefined];
        if (Number(d) < 1 || Number(d) > 31 || !validYear(y))
            return null;
        return `${dPrefix}${d}${dot}${monthGap}${y && yGap ? `${yGap}${y}` : ""}`;
    });
}
/** Normalizes OCR line-wrap hyphenation, stray pipe/bullet artifacts, and O/l digit confusions in Danish times/dates. */
export function normalizeOcrText(raw) {
    if (!raw)
        return "";
    let text = raw
        .replace(/\r\n?/g, "\n")
        .replace(/\u00A0/g, " ")
        .replace(/\u00AD[ \t]*\n[ \t]*|\u00AD|[\u200B-\u200D\uFEFF]/g, "");
    for (let pass = 0; pass < 4; pass += 1) {
        const joined = text.replace(LINE_WRAP_HYPHEN_RE, "$1$2");
        if (joined === text)
            break;
        text = joined;
    }
    const cleaned = text
        .replace(KL_NEWLINE_RE, "$1 ")
        .split("\n")
        .map((line) => EMPTY_ARTIFACT_LINE_RE.test(line)
        ? ""
        : line
            .replace(UNICODE_BULLET_RE, "- ")
            .replace(EDGE_PIPE_RE, "")
            .replace(INLINE_PIPE_RE, " ")
            .replace(/[ \t]{2,}/g, " ")
            .trim())
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    return fixOcrDates(fixOcrTimes(fixPosterDigitSwaps(cleaned)));
}
/** Finds a valid clock time or dot-separated time range (excluding date ranges like d. 4.12-6.12). */
export function findTimeExpression(text) {
    return findTimeExpressionWithGuard(text, isPlausibleDotTimeRange);
}
/** Extracts combined time + venue/street expression from prose or OCR blocks. */
export function extractTimePlace(text) {
    const parts = [];
    const timeExpr = findTimeExpression(text);
    if (timeExpr)
        parts.push(timeExpr);
    const placeExpr = extractPlaceFromText(text);
    if (placeExpr && !parts.some((p) => p.includes(placeExpr)))
        parts.push(placeExpr);
    return parts.length > 0 ? parts.join(", ") : null;
}
/** Drops LLM time_place values that are purely payment, deadline, RSVP, or date phrases. */
export function sanitizeLlmTimePlace(raw, hasExplicitDate) {
    return sanitizeLlmTimePlaceWithGuard(raw, hasExplicitDate, findTimeExpression);
}
