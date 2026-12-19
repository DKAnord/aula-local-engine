import { EXTRA_EXCURSION_CUE_SOURCE, KOMMENTER_DEADLINE_SOURCE, OUTAGE_CHANGE_CUE_SOURCE, PARENT_SIGNUP_CUE_SOURCE, } from "./action-cues.js";
import { coerceNullString } from "./danish-date.js";
import { extractSubjectSwapPackingItem, isNegatedPackingText, stripQuotedTitles, } from "./excursion-guards.js";
import { isCanteenMenuPriceNoise, isInstitutionalBudgetOrGovernanceNoise, } from "./governance-and-ocr-guards.js";
import { hasExplicitConsentRequest, hasExtraBirthdayCue, hasExtraExcursionClassificationCue, hasExtraExplicitRsvpFormCue, hasExtraScheduleOrCateringChange, stripNonClosureLukket, } from "./hard-eval-guards.js";
import { isProceedsToClassFundOnly, stripGiftBudgetCaps, } from "./noise-recap-guards.js";
import { isBioExcursionText } from "./skema-rules.js";
import { CAMP_RETURN_CUE_RE, COMPOUND_TUR_RE, isEarlyDismissalOrClosure, } from "./standing-rule-guard.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
export const LEAD_DAYS_BY_TYPE = {
    husk: 1,
    tur: 1,
    aendring: 1,
    betaling: 2,
    svarfrist: 2,
    foedselsdag: 4,
};
const VALID_TYPES = new Set([
    "husk",
    "tur",
    "foedselsdag",
    "betaling",
    "svarfrist",
    "aendring",
]);
const CANCEL_OR_REFUND_RE = wordWrap("aflyst|aflysning|aflyses|annulleret|annulleres|udgår|refunderes|tilbagebetales");
const SVARFRIST_LEAD_RE = ubRegExp(String.raw `^\s*svarfrist${UB_END}`, "i");
const DIRECT_PAYMENT_TYPE_RE = ubRegExp(String.raw `mobilepay|(?:box|boks)\s*(?:[:#-]\s*|(?:er|hedder)\s+)?\d{4}[a-z]{0,3}|(?<![\p{L}\d]|\d\.)\d{1,5}\s*(?:,-|kr\.?|dkk)(?=$|[^\p{L}\d_])|indbetal|betales`, "i");
const BETALING_WORD_RE = wordWrap("betaling");
const KLASSEKASSE_TYPE_RE = /klassekasse/i;
const HARD_CHANGE_RE = ubRegExp(String.raw `aflyst|aflysning|${UB_START}udgår${UB_END}|ingen\s+(?:idræt|svømning|gymnastik|udeskole|bibliotek\w*|mini-?bib\w*)|lukket|erstatningsfri\w*|skemaændring|(?<!${UB_START}(?:ingen|uden)\s+)(?<!${UB_START}uden\s+særlige\s+)${UB_START}(?:bemærk\s+)?ændring(?:er)?(?=\s*:|\s+(?:i|af|til|på)${UB_END})|${UB_START}slå(?:et|s)\s+sammen${UB_END}|${UB_START}mødetid\w*\s+(?:er\s+)?(?:ændret|flyttet)${UB_END}|${OUTAGE_CHANGE_CUE_SOURCE}`, "i");
const LUKKET_TOKEN_RE = ubRegExp(`${UB_START}lukket${UB_END}`, "gi");
const SAME_SENT = String.raw `(?:[^.!?\n]|\.(?!\s+[A-ZÆØÅ]|$))`;
const EXPLICIT_RSVP_DEADLINE_RE = ubRegExp([
    String.raw `${UB_START}tilmelding\w*${UB_END}${SAME_SENT}{0,80}${UB_START}(?:senest|inden|før)${UB_END}`,
    String.raw `${UB_START}(?:senest|inden|før)${UB_END}${SAME_SENT}{0,80}${UB_START}tilmelding\w*${UB_END}`,
    String.raw `${UB_START}(?:\p{L}*samtykke(?:seddel|sedlen|erklæring\w*)?|tilladelse\w*)${UB_END}${SAME_SENT}{0,90}${UB_START}(?:senest|inden|før|frist\w*)${UB_END}`,
    String.raw `${UB_START}(?:senest|inden|før|frist\w*)${UB_END}${SAME_SENT}{0,90}${UB_START}(?:\p{L}*samtykke(?:seddel|sedlen|erklæring\w*)?|tilladelse\w*)${UB_END}`,
    String.raw `${UB_START}log(?:ge)?\s+(?:ind\s+)?på\s+aula${UB_END}${SAME_SENT}{0,90}${UB_START}(?:senest|inden\s+(?:kl\.?|d\.?|\d|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|i\s+morgen|weekenden)|(?:sidste\s+|ny\s+|forlænget\s+)?frist\w*)${UB_END}`,
    String.raw `${UB_START}(?:senest|inden|frist\w*)${UB_END}${SAME_SENT}{0,90}${UB_START}log(?:ge)?\s+(?:ind\s+)?på\s+aula${UB_END}`,
    KOMMENTER_DEADLINE_SOURCE,
].join("|"), "i");
const SWAPPED_AROUND_RE = wordWrap("byttet\\s+rundt");
const LOST_FOUND_EMPTYING_RE = ubRegExp(String.raw `(?:glemt(?:e)?\s+(?:tøj|sager|ting)|glemtekass[\p{L}]*|garderob[\p{L}]*|vi\s+(?:tømmer|rydder))[\s\S]{0,65}${UB_START}(?:tømm(?:er|es)|rydd(?:er|es))${UB_END}`, "i");
const SU_TOKEN_RE = ubRegExp(String.raw `${UB_START}s\.?\s*u(?=\.|:|\s|$)`, "i");
const INVITE_ONLY_RE = wordWrap("inviterer(?:\\s+til)?|invitation|velkommen\\s+til(?!\\s+at(?![\\p{L}\\d_]))");
const LEAD_RSVP_RE = ubRegExp(String.raw `^\s*(?:s\.?\s*u\.?|svarfrist)${UB_END}`, "i");
const MEDBRING_RE = wordWrap("medbring\\w*");
const HUSK_WORD_RE = wordWrap("husk");
const EXCURSION_TYPE_RE = ubRegExp(String.raw `udflugt|lejrskole|ekskursion|teatertur\w*|båltur\w*|skovtur\w*|fagdag\s+ud\s+af\s+huset|ud\s+af\s+huset|(?:vi|hele\s+klassen|klassen|børnene|eleverne)\s+(?:tager|kører)\s+(?:afsted\s+)?(?:til|på)${UB_END}|(?:vi\s+)?tager\s+(?:bussen|toget)|tager\s+(?:bus|tog)\s+til${UB_END}|går\s+turen\s+til${UB_END}|cykle\w*\s+rundt|${UB_START}på\s+tur${UB_END}|besøg(?:er)?(?:\s+(?:i|på))?\s+[^\n.!?]{0,25}${UB_START}(?:\p{L}*kirke|\p{L}*museum|\p{L}*museet|naturcenter\w*|naturcentr\w*|naturskol\w*|bibliotek|teater|svømmehal\w*|skøjtehal\w*|skøjtebane\w*|ishal\w*|skov|bondegård|zoo|akvarium|biograf|rådhus)|${UB_START}(?:\p{L}*museum|\p{L}*museet|naturcenter\w*|naturcentr\w*|naturskol\w*|skøjtehal\w*|skøjtebane\w*|ishal\w*|vinterbål\w*|bålplads\w*|julekoncert\w*|klassefest\w*|forældrefest\w*)${UB_END}|${UB_START}tur\s+(?:til(?!\s+at${UB_END})|i)${UB_END}|${EXTRA_EXCURSION_CUE_SOURCE}`, "i");
const LUCIA_EVENT_RE = ubRegExp(String.raw `${UB_START}(?:gå\s+)?lucia(?:\s*optog\w*|fest)?${UB_END}`, "i");
const LUCIA_EXTERNAL_TRIP_RE = wordWrap("kirke\\w*|plejehjem\\w*|museum|museet|bussen|toget|udflugt\\w*|ekskursion\\w*|på\\s+tur");
const GIVE_BESKED_RSVP_RE = ubRegExp(String.raw `${UB_START}giv(?:e|er)?\s+(?:gerne\s+)?(?:os\s+|mig\s+)?besked\s+til\s+(?:os|mig|stuen|vuggestuen|børnehaven|sfo\w*|pædagog\w*|lærer\w*|kontoret|klassen)${UB_END}`, "i");
const PARENT_SIGNUP_RE = ubRegExp(PARENT_SIGNUP_CUE_SOURCE, "i");
/** Classifies a Danish school action item while guarding proceeds-only `klassekasse` chatter against false `betaling`. */
export function classifyItemType(text, llmType) {
    const normalizedLlm = coerceNullString(llmType)?.toLowerCase();
    if ((/f[øo]dselsdag|foedselsdag/i.test(text) || hasExtraBirthdayCue(text)) &&
        !SVARFRIST_LEAD_RE.test(text) &&
        normalizedLlm !== "svarfrist") {
        return "foedselsdag";
    }
    if (CANCEL_OR_REFUND_RE.test(text)) {
        return "aendring";
    }
    if (!isInstitutionalBudgetOrGovernanceNoise(text) &&
        !isCanteenMenuPriceNoise(text) &&
        (DIRECT_PAYMENT_TYPE_RE.test(stripGiftBudgetCaps(text)) ||
            (BETALING_WORD_RE.test(text) && !EXCURSION_TYPE_RE.test(text)) ||
            (KLASSEKASSE_TYPE_RE.test(text) && !isProceedsToClassFundOnly(text)))) {
        return "betaling";
    }
    const swapPackItem = extractSubjectSwapPackingItem(text);
    const hasExplicitRsvpDeadline = EXPLICIT_RSVP_DEADLINE_RE.test(text) || hasExtraExplicitRsvpFormCue(text);
    const baseHardChangeTarget = stripNonClosureLukket(text);
    const hardChangeTarget = hasExplicitRsvpDeadline
        ? baseHardChangeTarget.replace(LUKKET_TOKEN_RE, " ")
        : baseHardChangeTarget;
    const hasHardChangeOrCancel = HARD_CHANGE_RE.test(hardChangeTarget) ||
        hasExtraScheduleOrCateringChange(text) ||
        (!hasExplicitRsvpDeadline && isEarlyDismissalOrClosure(text)) ||
        (!hasExplicitRsvpDeadline && isNegatedPackingText(text));
    if (hasHardChangeOrCancel ||
        (!swapPackItem && SWAPPED_AROUND_RE.test(text))) {
        return "aendring";
    }
    const hasRsvpCue = hasExplicitRsvpDeadline ||
        hasExplicitConsentRequest(text) ||
        /svarfrist|tilmelding|indskrivning|sidste\s+frist|deadline\s+for/i.test(text) ||
        LOST_FOUND_EMPTYING_RE.test(text) ||
        /(?:d\.?\s*)?\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?\s+(?:til|på)\s+(?:tlf\.?|telefon|sms|mobil)/i.test(text) ||
        GIVE_BESKED_RSVP_RE.test(text) ||
        PARENT_SIGNUP_RE.test(text) ||
        (SU_TOKEN_RE.test(text) &&
            (!INVITE_ONLY_RE.test(text) || LEAD_RSVP_RE.test(text)) &&
            !MEDBRING_RE.test(text));
    if (hasRsvpCue) {
        return "svarfrist";
    }
    if (swapPackItem) {
        return "husk";
    }
    const unquotedText = stripQuotedTitles(text);
    const isLuciaExcursion = LUCIA_EVENT_RE.test(unquotedText) &&
        !/luciahygge/i.test(unquotedText) &&
        (!(MEDBRING_RE.test(text) || HUSK_WORD_RE.test(text)) ||
            LUCIA_EXTERNAL_TRIP_RE.test(unquotedText));
    if (EXCURSION_TYPE_RE.test(unquotedText) ||
        hasExtraExcursionClassificationCue(unquotedText) ||
        COMPOUND_TUR_RE.test(unquotedText) ||
        CAMP_RETURN_CUE_RE.test(unquotedText) ||
        isBioExcursionText(unquotedText) ||
        isLuciaExcursion) {
        return "tur";
    }
    if (normalizedLlm === "tur" &&
        !/juleklip\w*|informationsmøde|julehygge|julefrokost|forældrekaffe|bedsteforældredag|luciahygge|fastelavn/i.test(text)) {
        return "tur";
    }
    if (normalizedLlm &&
        VALID_TYPES.has(normalizedLlm) &&
        normalizedLlm !== "foedselsdag" &&
        normalizedLlm !== "betaling" &&
        normalizedLlm !== "tur") {
        return normalizedLlm;
    }
    return "husk";
}
