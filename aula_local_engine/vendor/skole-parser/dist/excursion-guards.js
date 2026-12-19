import { HARD_DEADLINE_RE, ROUTINE_HOMEWORK_RE } from "./action-cues.js";
import { normalizeSalutationKerning } from "./ocr-danish-repair.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
const QUOTED_TITLE_RE = /"[^"\n]*"|“[^“”\n]*[“”]|”[^”\n]*”|„[^“”\n]*[“”]|»[^«»\n]*[«»]|«[^«»\n]*[«»]|(?:"[^"\n]{1,80}|“[^“”\n]{1,80}|„[^“”\n]{1,80}|»[^«»\n]{1,80})(?:…|\.{3}|$)/g;
const SINGLE_QUOTED_BOOK_RE = ubRegExp(String.raw `(${UB_START}(?:hæftet|bogen|kapitel(?:\s+\d+)?|historien|teksten|filmen|læs(?:e|er|te)|arbejder\s+med)\s+)'[^'\n]{3,60}(?:'|…|\.{3}|$)`, "gi");
export const ROUTINE_HOMEWORK_EXCURSION_SKIP_RE = wordWrap([
    "læsebogen",
    "arbejdsbog\\w*",
    "workbook\\w*",
    "opgavebog\\w*",
    "opgavehæfte\\w*",
    "lektie[rn]?\\s+til\\s+(?:ugen|mandag|tirsdag|onsdag|torsdag|fredag)",
    "læs(?:e)?\\s+kapitel\\s+\\d+",
    "lektie[rn]?(?:\\s+til\\s+[^\\n:]{1,25})?\\s*:[^\\n]{0,80}(?:læs(?:e|er)?|kapitel|hæfte(?:t)?|bog(?:en)?|side|s\\.\\s*\\d)",
    "læses\\s+hjemmefra",
    "laves\\s+(?:hjemme|på\\s+klassen)",
    "s\\.\\s*\\d+\\s*[-–]\\s*\\d+",
]);
const FORMAL_ASSIGNMENT_OR_BRING_RE = wordWrap([
    "månede?sopgave\\w*",
    "aflever(?:e|es|er|ing)?",
    "boganmeldelse\\w*",
    "fremlæggelse\\w*",
    "medbring\\w*",
    "medbragt",
    `skal\\s+(?:have|tage)\\s+[\\p{L}\\d\\s]{1,25}med`,
    "sidste\\s+frist",
    "deadline",
    "tilmelding",
    "mobilepay",
    "klassekasse",
]);
/** Strips quoted book/story/film titles before excursion cue detection. */
export function stripQuotedTitles(text) {
    return text
        .replace(QUOTED_TITLE_RE, " ")
        .replace(SINGLE_QUOTED_BOOK_RE, "$1 ")
        .replace(/\s+/g, " ")
        .trim();
}
/** True on routine textbook/workbook homework lines that must not mark excursion days. */
export function isRoutineHomeworkExcursionLine(text) {
    return ROUTINE_HOMEWORK_EXCURSION_SKIP_RE.test(text);
}
/** Suppresses routine textbook/workbook homework ("laves inden fredag") unless it carries formal submission or bring cues. */
export function isRoutineHomeworkOnly(text) {
    if (!ROUTINE_HOMEWORK_RE.test(text) &&
        !isRoutineHomeworkExcursionLine(text)) {
        return false;
    }
    if (FORMAL_ASSIGNMENT_OR_BRING_RE.test(text))
        return false;
    return (!HARD_DEADLINE_RE.test(text) ||
        !/(?:månedsopgave|aflever|sidste\s+frist|deadline|tilmelding)/i.test(text));
}
const LESSON_SLOT_RE = ubRegExp(String.raw `(?<!${UB_START}d\.?\s*)${UB_START}(\d{1,2})([:.])(\d{2})\s*[-–]\s*(\d{1,2})([:.])(\d{2})${UB_END}`, "i");
const EXCURSION_START_TIME_RE = ubRegExp(String.raw `(?<!${UB_START}(?:retur|hjemme|tilbage|slut(?:ter)?|hentes)\s+(?:kl\.?\s*)?)(?:${UB_START}(?:afgang|mødetid|starter|fra|kl\.?)\s*)(\d{1,2})[:.](\d{2})${UB_END}`, "i");
/** Parses `HH:MM-HH:MM` or `HH.MM-HH.MM` lesson/event time slots into minutes since midnight. */
export function parseLessonSlotMinutes(text) {
    if (!text)
        return null;
    const m = LESSON_SLOT_RE.exec(text);
    if (!m?.[1] || !m[3] || !m[4] || !m[6])
        return null;
    const h1 = Number(m[1]);
    const m1 = Number(m[3]);
    const h2 = Number(m[4]);
    const m2 = Number(m[6]);
    if (h1 > 23 || m1 > 59 || h2 > 23 || m2 > 59)
        return null;
    const start = h1 * 60 + m1;
    const end = h2 * 60 + m2;
    return end > start ? { start, end } : null;
}
/** Parses excursion range slots or open-ended start times ("afgang kl. 12:00") so half-day trips keep morning PE. */
export function parseExcursionSlotMinutes(text) {
    const range = parseLessonSlotMinutes(text);
    if (range)
        return range;
    if (!text)
        return null;
    const m = EXCURSION_START_TIME_RE.exec(text);
    if (!m?.[1] || !m[2])
        return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h > 23 || min > 59)
        return null;
    const start = h * 60 + min;
    return { start, end: Math.max(start + 120, 16 * 60) };
}
/** True only when both slots exist and do not overlap (`endA <= startB || endB <= startA`). */
export function areLessonSlotsDisjoint(a, b) {
    if (!a || !b)
        return false;
    return a.end <= b.start || b.end <= a.start;
}
const NEGATED_PACKING_RE = wordWrap([
    `(?:skal|behøver|må)\\s+(?:alligevel\\s+|dog\\s+|heller\\s+)?ikke\\s+(?:længere\\s+|mere\\s+|alligevel\\s+)?(?:at\\s+)?(?:medbring\\w*|pakke[rs]?|pakkes|tages\\s+med|(?:have|tage)${UB_END}[^.!?\\n]{0,40}${UB_START}med)`,
    `ikke\\s+(?:længere\\s+|alligevel\\s+)?(?:skal|behøver|må)\\s+(?:at\\s+)?(?:medbring\\w*|pakke[rs]?|pakkes|tages\\s+med|(?:have|tage)${UB_END}[^.!?\\n]{0,40}${UB_START}med)`,
    `ikke\\s+nødvendig[t]?\\s+(?:at\\s+)?(?:medbring\\w*|pakke\\w*|(?:have|tage)${UB_END}[^.!?\\n]{0,30}${UB_START}med)`,
    `slipper\\s+for\\s+(?:at\\s+)?(?:medbring\\w*|pakke\\w*|(?:have|tage)${UB_END}[^.!?\\n]{0,30}${UB_START}med)`,
    "medbring\\s+ikke",
    `tag\\s+ikke${UB_END}[^.!?\\n]{0,30}${UB_START}med`,
]);
const NEGATED_BARE_MED_RE = ubRegExp(String.raw `${UB_START}skal\s+(?:alligevel\s+|dog\s+|heller\s+)?ikke\s+(?:længere\s+|mere\s+)?med(?=\s|$|[.,!?])`, "i");
const HVIS_WORD_RE = wordWrap(["hvis"]);
/** True when text explicitly says gear/items do NOT need to be brought. */
export function isNegatedPackingText(text) {
    if (NEGATED_PACKING_RE.test(text))
        return true;
    return NEGATED_BARE_MED_RE.test(text) && !HVIS_WORD_RE.test(text);
}
const SUBJECT_SWAP_CUE_RE = wordWrap(["byttet\\s+rundt"]);
const SWAP_PACK_ITEM_RE = ubRegExp(String.raw `${UB_START}(?:husk(?:e)?|medbring\w*|skal\s+(?!ikke${UB_END})(?:[\p{L}\d]+\s+){0,2}have)${UB_END}[\s\S]{0,45}${UB_START}(biblioteksbøger\w*|idrætstøj|gymnastiktøj|svømmetøj|badetøj|udetøj|regntøj|termotøj|skiftetøj|[a-zæøå]{3,}bøger(?:ne)?|[a-zæøå]+bog(?:en)?)${UB_END}`, "i");
/** Extracts the concrete packing item when a segment combines a schedule swap with a bag requirement. */
export function extractSubjectSwapPackingItem(text) {
    if (!SUBJECT_SWAP_CUE_RE.test(text) || isNegatedPackingText(text)) {
        return null;
    }
    const match = SWAP_PACK_ITEM_RE.exec(text);
    const item = match?.[1]?.trim().toLowerCase();
    return item || null;
}
const SPEAKER_PREFIX_RE = /^(?:(?!(?:lærer|pædagog|skoleleder|viceleder|afdelingsleder|træner|kontaktforælder|emne|besked|opslag|vigtigt|info|nb|obs|bemærk|husk|lektier)(?![\p{L}\d_]))[A-ZÆØÅ][\p{L}-]{1,24}(?:\s*\([^)\n]{1,40}\))?\s*:\s*)+/iu;
const QUESTION_OR_REPLY_DIRECTIVE_GUARD_RE = ubRegExp(String.raw `${UB_START}(?:husk|medbring\w*|senest|deadline|sidste\s+frist|mobilepay|klassekasse)${UB_END}|${UB_START}\d{8}${UB_END}|https?:\/\/|(?<![\p{L}\d]|\d\.)\d{1,5}(?:[,.]\d{2})?\s*(?:kr\.?|,-|dkk)${UB_END}`, "i");
const PARENT_QUESTION_LEAD_RE = ubRegExp(String.raw `^(?:(?:hej(?:\s+(?:alle|forældre|med\s+jer))?|kære(?:\s+(?:alle\s+)?forældre)?)[.,!:\s]+)?(?:hvornår|hvad|hvor|hvem|hvilke[nt]?|skal\s+(?:børnene|eleverne|vi|de|man|dit\s+barn|børn)|er\s+(?:der|det)|har\s+(?:nogen|i|vi)|må\s+(?:børnene|vi|man|jeg|de|barnet)|kan\s+(?:nogen|vi|i|man|jeg|de|barnet)|ved\s+(?:nogen|i|du)|får\s+(?:børnene|eleverne|de|vi)|kommer\s+(?:der|vi|i)|gælder\s+(?:det|dette)|bliver\s+(?:der|det)|giver\s+i)${UB_END}`, "i");
const SHORT_PLEASANTRY_RE = /^(?:hej(?:\s+(?:alle|forældre|med\s+jer))?|hvor\s+(?:hyggeligt|dejligt|fint|godt|skønt)|tak(?:\s+for\s+(?:info|besked\w*|svar\w*))?|ok(?:ay)?|super|top|perfekt|fint)[!.,:\s]*$/i;
/** Filters single-question parent replies ("Skal børnene have noget særligt med...?") while keeping teacher "??" emoji artifacts and directives. */
export function isParentQuestionNoise(text) {
    const trimmed = text.trim();
    if (!/[^?]\?\s*$/.test(trimmed))
        return false;
    if (QUESTION_OR_REPLY_DIRECTIVE_GUARD_RE.test(trimmed))
        return false;
    const normalized = normalizeSalutationKerning(trimmed)
        .replace(SPEAKER_PREFIX_RE, "")
        .trim();
    const parts = normalized
        .split(/(?<=[.!])(?<!(?:^|[^\p{L}\d])(?:d|kl|nr|ca|bl\.a|fx|s)\.)\s+/u)
        .map((p) => p.trim())
        .filter(Boolean);
    if (parts.length === 0)
        return false;
    for (let i = 0; i < parts.length - 1; i += 1) {
        const p = parts[i] ?? "";
        if (!p.endsWith("?") && !SHORT_PLEASANTRY_RE.test(p))
            return false;
    }
    const last = parts.at(-1) ?? "";
    return (PARENT_QUESTION_LEAD_RE.test(last) && !/[^?]\?[\s\S]*[^?\s]/.test(trimmed));
}
const PARENT_ACK_LEAD_RE = ubRegExp(String.raw `^(?:top|super|perfekt|fedt|fint|ok(?:ay)?|nej|skønt|dejligt|herligt|modtaget|noteret|aftale|tak(?:\s+for\s+(?:hurtig\s+)?(?:info|besked\w*|opdatering\w*|svar\w*|hjælp\w*))?|det\s+er\s+(?:modtaget|noteret|aftalt|fint|super)|vi\s+ses|vi\s+kommer(?:\s+gerne)?)\s*[!.,:-]\s*(?:[\p{L}-]+\s+er\s+klar\s*[-–,]?\s*)?(?:vi\s+(?:pakker|medbringer|husker|sørger\s+for|gør\s+det|dropper\s+lommepenge\w*|klarer\s+det|skal\s+nok\s+(?:pakke|huske|medbringe|gøre)|lader\s+[^\n.!?]{1,30}\s+blive\s+hjemme|har\s+(?:pakket|betalt|overført|tilmeldt|noteret|set))|det\s+(?:pakker|husker|tager|gør|har)\s+(?:vi|jeg)|jeg\s+(?:pakker|har\s+(?:pakket|betalt|overført|tilmeldt))|nu\s+gik\s+(?:overførslen|betalingen)[^.!?]{0,25}\s+igennem)${UB_END}`, "i");
const ACK_TEACHER_DIRECTIVE_GUARD_RE = ubRegExp(String.raw `${UB_START}(?:alle\s+(?:børn\w*|elever\w*|forældre)|(?:eleverne|børnene|i)\s+skal|husk\s+at|senest|deadline|sidste\s+frist|mobilepay|klassekasse)${UB_END}|${UB_START}\d{8}${UB_END}`, "i");
const UNDATED_ONNX_BRING_IMP_RE = ubRegExp(String.raw `${UB_START}(?:husk(?:\s+at)?|medbring\w*|skal\s+(?:[\p{L}\d]+\s+){0,3}(?:have|tage)(?:\s+[\p{L}\d]+){0,4}\s+med|bedes\s+medbring\w*|pak(?:ke)?\s+(?:altid|gerne)?)${UB_END}`, "i");
const UNDATED_ONNX_GEAR_OBJ_RE = wordWrap("skiftetøj|regntøj|badetøj|termotøj|udetøj|idrætstøj|gymnastiktøj|håndklæde|svømmebriller|madpakke|drikkedunk|gummistøvler|vandresko|solide\\s+støvler|varmt\\s+tøj|vintertøj|overtøj|vanter|hue|halstørklæde|chromebook|oplader|biblioteksbøger\\w*|penalhus|passer|vinkelmåler|lineal|skøjter|turrygsæk|rygsæk|gave|pakke|kage|boller|frugt|navn\\s+i");
/** True only when an undated ONNX-rescued `husk` line carries an explicit bring/prep imperative and a concrete gear object. */
export function isActionableUndatedOnnxHusk(text) {
    return (UNDATED_ONNX_BRING_IMP_RE.test(text) && UNDATED_ONNX_GEAR_OBJ_RE.test(text));
}
/** Filters short parent acknowledgement replies ("Top, vi pakker en gammel skjorte i tasken!"). */
export function isParentAckReplyNoise(text) {
    const trimmed = normalizeSalutationKerning(text)
        .replace(/\s+/g, " ")
        .trim()
        .replace(SPEAKER_PREFIX_RE, "")
        .trim();
    if (!trimmed || trimmed.length > 160)
        return false;
    if (ACK_TEACHER_DIRECTIVE_GUARD_RE.test(trimmed))
        return false;
    return PARENT_ACK_LEAD_RE.test(trimmed);
}
