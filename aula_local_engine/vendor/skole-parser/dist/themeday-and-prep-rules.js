import { extractExplicitDates } from "./danish-date.js";
import { isPastRecapNoise } from "./noise-recap-guards.js";
import { findTimeExpression } from "./ocr-clean.js";
import { isStandingPolicyRule } from "./standing-rule-guard.js";
import { UB_END, UB_START, ubRegExp, ubWrap, wordWrap, } from "./unicode-boundary.js";
const SCHOOL_THEME_DAY_PREFIXES = [
    "maler",
    "tema",
    "emne",
    "projekt",
    "idræts",
    "motions",
    "trivsels",
    "skov",
    "ude",
    "(?:jule|påske)?klippe",
    "(?:jule)?bage",
    "teater",
    "musik",
    "læse",
    "lege",
    "fastelavns",
    "affalds",
    "aktivitets",
    "værksteds",
    "krea(?:tiv)?",
    "natur",
    "bål",
    "svømme",
    "skøjte",
    "(?:bræt)?spil(?:s)?",
    "sports",
    "bevægelses",
    "sang",
    "film",
    "kunst",
    "mad(?:lavnings)?",
    "rengørings",
    "oprydnings",
    "venskabs",
    "science",
].join("|");
export const SCHOOL_THEME_DAY_RE = ubRegExp(`${UB_START}(?:${SCHOOL_THEME_DAY_PREFIXES})-?dag(?:en|e|ene)?${UB_END}`, "i");
export const SOFT_CLOTHING_PREP_RE = ubRegExp([
    ubWrap("praktisk\\s+(?:tøj|påklædning|fodtøj)"),
    ubWrap("tøj(?:,|\\s+)?\\s*(?:der|som)\\s+(?:gerne\\s+)?må\\s+(?:blive\\s+)?(?:beskidt|snavset|plettet|ødelagt)"),
    ubWrap("gammelt\\s+tøj"),
    ubWrap("udendørs-?tøj"),
    ubWrap("(?:varmt\\s+|ekstra\\s+|godt\\s+)?tøj\\s+til\\s+udendørs\\s+(?:arbejde|aktivitet\\w*|leg|brug|dag\\w*|undervisning)"),
    ubWrap("(?:påklædning|tøj)\\s+(?:der\\s+passer\\s+)?efter\\s+vejret"),
    ubWrap("klædt\\s+på\\s+efter\\s+vejret"),
    ubWrap("malertøj|arbejdstøj"),
].join("|"), "i");
const HABITUAL_SCHEDULE_RE = wordWrap([
    "plejer\\s+at",
    "hver\\s+(?:anden\\s+)?(?:man|tirs|ons|tors|fre|lør|søn)dag",
    "om\\s+(?:man|tirs|ons|tors|fre|lør|søn)dagen",
    "hver\\s+uge",
    "hver\\s+(?:dag|morgen)",
    "altid",
    "generelt",
    "til\\s+hverdag",
    "alle\\s+hverdage",
]);
const RECURRING_OR_PAST_WEEKDAY_RE = ubRegExp([
    String.raw `${UB_START}(?:hver\s+(?:anden\s+)?(?:man|tirs|ons|tors|fre|lør|søn)dag|om\s+(?:man|tirs|ons|tors|fre|lør|søn)dagen)${UB_END}`,
    String.raw `${UB_START}i\s+(?:mandags|tirsdags|onsdags|torsdags|fredags|lørdags|søndags)${UB_END}`,
].join("|"), "gi");
const CONCRETE_WEEKDAY_RE = wordWrap([
    "mandag",
    "tirsdag",
    "onsdag",
    "torsdag",
    "fredag",
    "lørdag",
    "lordag",
    "søndag",
    "sondag",
    "i\\s+morgen",
]);
const PAST_TENSE_THEME_RE = wordWrap([
    "havde",
    "afholdt",
    "var\\s+(?:en|der)",
    "i\\s+går",
    "sidste\\s+uge",
    "i\\s+(?:mandags|tirsdags|onsdags|torsdags|fredags|lørdags|søndags)",
]);
const FUTURE_THEME_VERB_RE = wordWrap([
    "starter",
    "begynder",
    "skal",
    "holder",
    "har",
    "bliver",
    "er\\s+der",
]);
const CONT_BLOCK_PREV_RE = ubRegExp(String.raw `${UB_START}(?:klassekasse|betal\w*|indbetal\w*|mobilepay|s\.?\s*u\.?|senest|tilmelding|svar\s+udbedes)${UB_END}|\d+\s*(?:kr\.?|,-|dkk)`, "i");
const CONT_BLOCK_SEG_RE = wordWrap("aflyst|ingen\\s+idræt|lukket|mobilepay|klassekasse");
const THEME_PLACE_AFTER_RE = ubRegExp(String.raw `^\s+(?:i|på|ved)\s+([A-ZÆØÅ][\p{L}\d-]+(?:\s+[A-ZÆØÅ][\p{L}\d-]+)?)`, "");
/** True when text carries a concrete explicit date or single non-recurring weekday. */
export function hasConcreteDateOrWeekday(text) {
    if (extractExplicitDates(text, "2026-12-01").length > 0)
        return true;
    const cleaned = text.replace(RECURRING_OR_PAST_WEEKDAY_RE, " ");
    return CONCRETE_WEEKDAY_RE.test(cleaned);
}
function isPastOnlyThemeMention(text) {
    if (isPastRecapNoise(text))
        return true;
    return PAST_TENSE_THEME_RE.test(text) && !FUTURE_THEME_VERB_RE.test(text);
}
/** True for dated or timed Danish school theme/special-event days (excluding habitual schedules and past recaps). */
export function hasTimedOrDatedThemeDayCue(text, hasInheritedDate = false) {
    if (!SCHOOL_THEME_DAY_RE.test(text))
        return false;
    if (isPastOnlyThemeMention(text))
        return false;
    if (isStandingPolicyRule(text))
        return false;
    const hasExplicit = extractExplicitDates(text, "2026-12-01").length > 0;
    if (HABITUAL_SCHEDULE_RE.test(text) && !hasExplicit)
        return false;
    return (hasExplicit ||
        hasConcreteDateOrWeekday(text) ||
        findTimeExpression(text) !== null ||
        hasInheritedDate);
}
/** True for soft practical/outdoor clothing prep cues anchored to a concrete date, weekday, or inherited event date. */
export function hasAnchoredSoftClothingPrepCue(text, hasInheritedDate = false) {
    if (!SOFT_CLOTHING_PREP_RE.test(text))
        return false;
    if (isPastRecapNoise(text) || isStandingPolicyRule(text))
        return false;
    const hasExplicit = extractExplicitDates(text, "2026-12-01").length > 0;
    if (HABITUAL_SCHEDULE_RE.test(text) && !hasExplicit)
        return false;
    return hasExplicit || hasConcreteDateOrWeekday(text) || hasInheritedDate;
}
/** Combined cue check for dated/timed school theme days and anchored soft clothing prep. */
export function hasThemeDayOrClothingPrepCue(text, hasInheritedDate = false) {
    return (hasTimedOrDatedThemeDayCue(text, hasInheritedDate) ||
        hasAnchoredSoftClothingPrepCue(text, hasInheritedDate));
}
/** True when an undated soft clothing-prep sentence continues a preceding dated event in the same paragraph. */
export function isSoftClothingPrepContinuation(segment, prevSegment) {
    if (!SOFT_CLOTHING_PREP_RE.test(segment))
        return false;
    if (isStandingPolicyRule(segment) || isPastRecapNoise(segment))
        return false;
    if (hasConcreteDateOrWeekday(segment) || CONT_BLOCK_SEG_RE.test(segment)) {
        return false;
    }
    if (CONT_BLOCK_PREV_RE.test(prevSegment))
        return false;
    if (isStandingPolicyRule(prevSegment) || isPastRecapNoise(prevSegment)) {
        return false;
    }
    return hasConcreteDateOrWeekday(prevSegment);
}
/** Hard-anchor predicate protecting dated school theme days and practical clothing prep from ONNX noise suppression. */
export function isHardAnchoredThemeDayOrPrep(text) {
    if (isStandingPolicyRule(text) || isPastOnlyThemeMention(text))
        return false;
    const hasExplicit = extractExplicitDates(text, "2026-12-01").length > 0;
    if (HABITUAL_SCHEDULE_RE.test(text) && !hasExplicit)
        return false;
    return SCHOOL_THEME_DAY_RE.test(text) || SOFT_CLOTHING_PREP_RE.test(text);
}
function summarizeClothingPrepLabel(text) {
    if (/praktisk\s+(?:tøj|påklædning|fodtøj)/i.test(text))
        return "praktisk tøj";
    if (/gammelt\s+tøj/i.test(text))
        return "gammelt tøj";
    if (/udendørs-?tøj/i.test(text))
        return "udendørstøj";
    if (/malertøj/i.test(text))
        return "malertøj";
    if (/arbejdstøj/i.test(text))
        return "arbejdstøj";
    if (/(?:påklædning|tøj|klædt\s+på)\s+(?:der\s+passer\s+)?efter\s+vejret/i.test(text)) {
        return "tøj efter vejret";
    }
    if (SOFT_CLOTHING_PREP_RE.test(text))
        return "praktisk tøj";
    return null;
}
/** Formats a concise title for long theme-day segments so truncation never drops the theme day or clothing prep. */
export function buildThemeDayTitle(segment, type) {
    if (type !== "husk" && type !== "tur")
        return null;
    const m = SCHOOL_THEME_DAY_RE.exec(segment);
    if (!m?.[0])
        return null;
    const trimmed = segment.trim();
    const prepLabel = summarizeClothingPrepLabel(trimmed);
    if (trimmed.length <= 60 && !prepLabel)
        return null;
    const rawWord = m[0].trim();
    const dayTitle = rawWord.charAt(0).toUpperCase() + rawWord.slice(1).toLowerCase();
    if (prepLabel)
        return `${dayTitle} – ${prepLabel}`;
    const after = trimmed.slice((m.index ?? 0) + m[0].length);
    const placeMatch = THEME_PLACE_AFTER_RE.exec(after);
    if (placeMatch?.[0] && `${dayTitle}${placeMatch[0]}`.length <= 54) {
        return `${dayTitle}${placeMatch[0]}`;
    }
    return dayTitle;
}
