import { datedCoversUndatedChild } from "./dedupe-helpers.js";
import { classifyItemType } from "./item-classifier.js";
import { isSpecialBringDayCovered } from "./standing-rule-guard.js";
import { wordWrap } from "./unicode-boundary.js";
const CANCELLATION_AENDRING_RE = wordWrap("aflys\\w*|aflyst|aflysning|udgår|lukkedag\\w*|lukket|ingen\\s+(?:idræt|svømning|gymnastik|tur|skovtur|udflugt|skole|undervisning)");
const RESCHEDULE_TARGET_RE = wordWrap("(?:flyttet|rykket|udsættes|udskudt)\\s+til");
const FOOD_CLOSURE_CUE_RE = wordWrap("kantine\\w*|salatbar\\w*|køkken\\w*|skolebod\\w*");
const NON_FOOD_EVENT_CLOSURE_RE = wordWrap("skole[n]?|sfo(?:'?en)?|børnehav\\w*|vuggestu\\w*|svøm\\w*|idræt|gymnastik|tur\\w*|skovtur\\w*|udflugt\\w*");
const AUTO_REPLY_EXPLICIT_RE = wordWrap([
    "autosvar",
    "auto-?reply",
    "out\\s+of\\s+office",
    "fraværsmelding\\w*",
    "fraværende\\s+fra\\s+(?:kontoret|arbejde\\w*|skolen|mail\\w*)",
    "(?:besvarer|læser|tjekker)\\s+(?:ikke\\s+)?(?:mails?|e-?mails?|beskeder|aula)\\s+(?:igen|i\\s+perioden|før|under\\s+min\\s+ferie|mens\\s+jeg)",
    "(?:læser|tjekker|besvarer)\\s+ikke\\s+(?:mails?|e-?mails?|beskeder|aula)",
    "ved\\s+(?:akutte\\s+|hastende\\s+)?(?:henvendelser|hastesager|sager)\\s+(?:bedes\\s+(?:du|i)\\s+)?(?:kontakte?|henvend\\w*|ring\\w*)\\s+(?:til\\s+)?(?:kontoret|skolen|administration\\w*|ledelsen|sekretariat\\w*)",
]);
const FIRST_PERSON_VACATION_RE = wordWrap([
    "(?:jeg|undertegnede)\\s+(?:holder|er\\s+på|har|tager\\s+på)\\s+(?:jule|vinter|påske|sommer|efterårs)?ferie",
    "(?:jeg|undertegnede)\\s+er\\s+(?:desværre\\s+)?(?:fraværende|bortrejst|sygemeldt|på\\s+barsel|på\\s+kursus)",
    "(?:jeg\\s+)?er\\s+(?:først\\s+)?tilbage\\s+(?:på\\s+(?:kontoret|arbejde\\w*|jobbet|pinden)\\s+)?(?:mandag|tirsdag|onsdag|torsdag|fredag|d\\.?\\s*\\d|den\\s+\\d|i\\s+uge\\s*\\d|efter\\s+(?:ferien|jul|påske|weekenden))",
    "er\\s+på\\s+(?:jule|vinter|påske|sommer|efterårs)?ferie",
]);
const GROUP_RETURN_OR_CHILD_VACATION_GUARD_RE = wordWrap([
    "(?:bussen|toget|klassen|børnene|eleverne|vi)\\s+er\\s+(?:først\\s+)?tilbage",
    "(?:barnet|børnene|eleverne|dit\\s+barn|jeres\\s+barn)\\s+(?:holder|er\\s+på)\\s+(?:jule|vinter|påske|sommer|efterårs)?ferie",
    "ferie-?registrering\\w*",
    "feriepasning\\w*",
    "mobilepay",
    "klassekasse\\w*",
    "samtykke\\w*",
    "tilmelding\\w*",
    "skole-?hjem",
    "medbring\\w*",
    "(?:skolen|sfo(?:'?en)?|børnehaven|vuggestuen)\\s+(?:er\\s+|holder\\s+)lukket",
]);
/** Filters out-of-office, personal vacation, and auto-reply messages so ONNX rescue never emits false `svarfrist` items. */
export function isVacationOrAutoReplyNoise(text) {
    const trimmed = text.trim();
    if (!trimmed)
        return false;
    if (AUTO_REPLY_EXPLICIT_RE.test(trimmed))
        return true;
    if (!FIRST_PERSON_VACATION_RE.test(trimmed))
        return false;
    return !GROUP_RETURN_OR_CHILD_VACATION_GUARD_RE.test(trimmed);
}
function normSnippet(raw) {
    return raw.toLowerCase().replace(/\s+/g, " ").trim();
}
/** True when a rescue segment is already covered by an existing extracted action. */
export function isCoveredByExisting(seg, existingActions) {
    const normSeg = normSnippet(seg);
    if (normSeg.length < 14)
        return true;
    const segHead = normSeg.slice(0, Math.min(28, normSeg.length));
    return existingActions.some((a) => {
        const q = normSnippet(a.quote || a.title);
        if (!q)
            return false;
        const qHead = q.slice(0, Math.min(28, q.length));
        if (q.includes(segHead) || normSeg.includes(qHead))
            return true;
        return isSpecialBringDayCovered(seg, `${a.title} ${a.quote}`);
    });
}
/** Collects dates with an active `aendring` cancellation (excluding food-only closures and rescheduled target dates). */
export function collectCancelledActionDates(existingActions, targetChild) {
    const cancelled = new Set();
    for (const action of existingActions) {
        if (action.type !== "aendring" || !action.date)
            continue;
        if (targetChild &&
            action.child &&
            !datedCoversUndatedChild(action.child, targetChild) &&
            !datedCoversUndatedChild(targetChild, action.child)) {
            continue;
        }
        const text = `${action.title} ${action.quote}`;
        if (!CANCELLATION_AENDRING_RE.test(text))
            continue;
        if (RESCHEDULE_TARGET_RE.test(text))
            continue;
        if (FOOD_CLOSURE_CUE_RE.test(text) &&
            !NON_FOOD_EVENT_CLOSURE_RE.test(text)) {
            continue;
        }
        cancelled.add(action.date);
    }
    return cancelled;
}
/** True when a trip/pack rescue candidate falls on a date that already has a cancellation. */
export function isTripOrPackBlockedByCancellation(candidateDate, candidateType, cancelledDates) {
    if (!candidateDate || cancelledDates.size === 0)
        return false;
    if (candidateType !== "tur" && candidateType !== "husk")
        return false;
    return cancelledDates.has(candidateDate);
}
/** Maps a non-noise ONNX gate label + segment into a parser `ItemType`. */
export function mapOnnxLabelToItemType(label, seg) {
    const heuristicType = classifyItemType(seg);
    if (heuristicType === "aendring" ||
        heuristicType === "tur" ||
        heuristicType === "betaling" ||
        heuristicType === "foedselsdag") {
        return heuristicType;
    }
    if (label === "aendring")
        return "aendring";
    if (label === "pakke")
        return "husk";
    return "svarfrist";
}
