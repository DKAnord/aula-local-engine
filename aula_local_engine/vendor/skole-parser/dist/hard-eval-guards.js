import { UB_END, UB_START, ubRegExp, ubWrap, wordWrap, } from "./unicode-boundary.js";
const SAME_SENT = String.raw `(?:[^.!?\n]|\.(?!\s+[A-ZÆØÅ]|$))`;
const GROUP_SUBJ = String.raw `(?:(?:hele|alle)\s+)?(?:\d\.?\s*[a-zæøå]|klassen|børn(?:ene)?|eleverne|gruppen|stuen|børnehaven|vuggestuen|sfo(?:'?en)?|klubben|årgangen|\d\.?\s*årgang|holdet|vi)`;
const NON_CLOSURE_LUKKET_PRE_RE = ubRegExp(String.raw `${UB_START}(?:en|et)\s+lukket${UB_END}`, "gi");
const NON_CLOSURE_LUKKET_POST_RE = ubRegExp(String.raw `${UB_START}lukket(?=\s+(?:plast)?(?:bøtte|pose|beholder|boks|dåse|glas|flaske|madkasse|kasse|æske|emballage|sko)\w*${UB_END})`, "gi");
const EXTRA_SCHEDULE_CHANGE_RE = ubRegExp([
    ubWrap("(?:er|bliver|holder)\\s+låst"),
    ubWrap("låst\\s+(?:mellem|fra|hele|indtil|til\\s+kl\\.?|pga\\.?|grundet|kl\\.?)"),
    String.raw `${UB_START}ikke\s+(?:længere|mere|alligevel)\s+(?:skal|behøver|må)\s+(?:at\s+)?give\s+[^.!?\n]{0,40}${UB_START}med${UB_END}`,
    ubWrap("ingen\\s+turmadpakke\\w*"),
    String.raw `${UB_START}(?:spiser|bliver)\s+[^.!?\n]{0,30}${UB_START}hjemme${UB_END}[^.!?\n]{0,30}${UB_START}i\s+stedet${UB_END}`,
].join("|"), "i");
const EXTRA_EXPLICIT_RSVP_FORM_RE = ubRegExp([
    String.raw `${UB_START}(?:udfylde?|aflevere?|indsende?|upload(?:es|e)?|indberet(?:tes|te)?|bekræft(?:e)?)\s+${SAME_SENT}{0,85}(?:seddel|sedlen|skema\w*|erklæring\w*|modul\w*|\p{L}*samtykke\w*|tilladelse\w*|sommerfest\w*|gæster)${UB_END}${SAME_SENT}{0,85}${UB_START}(?:senest|inden|før|frist\w*)${UB_END}`,
    String.raw `${UB_START}(?:senest|inden|før|frist\w*)${UB_END}${SAME_SENT}{0,85}${UB_START}(?:udfylde?|aflevere?|indsende?|upload(?:es|e)?|indberet(?:tes|te)?|bekræft(?:e)?)\s+${SAME_SENT}{0,85}(?:seddel|sedlen|skema\w*|erklæring\w*|modul\w*|\p{L}*samtykke\w*|tilladelse\w*)${UB_END}`,
].join("|"), "i");
const EXTRA_BIRTHDAY_RE = ubRegExp(String.raw `(?:${UB_START}(?:indbydelse|invitation|inviterer|tillykke|fylder)[^\n.!?]{0,45}\d{1,2}\s*-?\s*års?${UB_END}|${UB_START}\d{1,2}\s*-?\s*års\s+(?:havefest|børnefest|fødselsdags?fest|fest)${UB_END}|${UB_START}gaveønske(?:r)?${UB_END})`, "i");
const EXTRA_EXCURSION_RE = ubRegExp([
    String.raw `${UB_START}(?:tager|kører)\s+${GROUP_SUBJ}\s+(?:(?:med|i)\s+)?(?:bus(?:sen)?|tog(?:et)?|rutebil(?:en)?)\s+(?:afsted\s+|ud\s+)?(?:til|på)${UB_END}(?!\s+(?:at|hjem|ferie\w*|juleferie\w*|vinterferie\w*|påskeferie\w*|sommerferie\w*|kl\.?|d\.?)${UB_END})`,
    String.raw `${UB_START}(?:tager|kører)\s+${GROUP_SUBJ}\s+(?:afsted\s+|ud\s+)?(?:til|på)${UB_END}(?!\s+(?:at|hjem|ferie\w*|juleferie\w*|vinterferie\w*|påskeferie\w*|sommerferie\w*|kl\.?|d\.?)${UB_END})`,
    String.raw `${UB_START}går\s+${GROUP_SUBJ}\s+til\s+(?!(?:at|hjem|skole\w*|frokost\w*|pause\w*|samling\w*|undervisning\w*|idræt|svømning|musik|billedkunst|madkundskab|håndværk|tysk|fransk|engelsk|dansk|matematik|fysik|biologi|geografi|historie|kristendom|sfo\w*)${UB_END})[\p{L}\d-]+(?=${SAME_SENT}*(?:kl\.?\s*\d|mellem\s+kl|fra\s+kl|husk|medbring|madpakke|drikkedunk))`,
    String.raw `${UB_START}besøger\s+${GROUP_SUBJ}\s+(?!(?:bedsteforældre|forældre|hinanden|os|dem|jer|skole|klassen)${UB_END})[\p{L}\d-]+(?:\s+[\p{L}\d-]+){0,3}(?=${SAME_SENT}*(?:busafgang|togafgang|kl\.?\s*\d|fra\s+kl|mellem\s+kl|retur))`,
    String.raw `${UB_START}går\s+${GROUP_SUBJ}\s+i\s+\p{L}*biograf\w*${UB_END}`,
    ubWrap("børnebiograf\\w*"),
].join("|"), "i");
const BARE_EMAIL_SUBJECT_RE = /^\s*Emne\s*:\s*[^\n]+$/i;
const ECHO_PICKUP_BY_TIME_RE = /^\s*(?:alle\s+)?børn(?:ene)?\s+(?:skal|bedes)\s+hente[ts]\s+senest\s+kl\.?\s*\d{1,2}(?:[.:]\d{2})?\s*\.?\s*$/i;
const UNDATED_RSVP_POSTER_TITLE_RE = ubRegExp(String.raw `^\s*(?:tilmelding|indskrivning)\s+(?:til|i|for)\s+(?:juleferie\w*|vinterferie\w*|påskeferie\w*|sommerferie\w*|efterårsferie\w*|feriepasning\w*|sfo(?:'?en)?|fritids\w*)(?:\s+\d\.?\s*[a-zæøå])?\s*$`, "i");
const EXTERNAL_CLUB_FREE_TRIAL_RE = wordWrap([
    "gratis\\s+prøvetræning",
    "tilmelding\\s+sker\\s+direkte\\s+på\\s+(?:klubbens|foreningens)\\s+hjemmeside",
]);
const SCHOOL_PAYMENT_GUARD_RE = wordWrap("mobilepay|klassekasse|indbetal");
/** Masks non-closure adjective uses of `lukket` (e.g. `en lukket plastbøtte`) before closure matching. */
export function stripNonClosureLukket(text) {
    return text
        .replace(NON_CLOSURE_LUKKET_PRE_RE, " ")
        .replace(NON_CLOSURE_LUKKET_POST_RE, " ");
}
/** True when text expresses door lock, catering transition, or home-lunch trip replacement. */
export function hasExtraScheduleOrCateringChange(text) {
    return EXTRA_SCHEDULE_CHANGE_RE.test(text);
}
/** True when text requests filling/submitting a slip, form, or module with an explicit deadline. */
export function hasExtraExplicitRsvpFormCue(text) {
    return EXTRA_EXPLICIT_RSVP_FORM_RE.test(text);
}
/** True when text carries birthday invitation cues (age-year invitation or gift wish). */
export function hasExtraBirthdayCue(text) {
    return EXTRA_BIRTHDAY_RE.test(text);
}
/** True when text matches general V2/group excursion cues not covered by base action cues. */
export function hasExtraExcursionClassificationCue(text) {
    return EXTRA_EXCURSION_RE.test(text);
}
/** Filters bare email `Emne:` echoes, clock-only pickup echo lines, external club free-trial flyers, and undated RSVP poster headings. */
export function isExtraHardEvalNoise(trimmed, meta) {
    if (BARE_EMAIL_SUBJECT_RE.test(trimmed))
        return true;
    if (ECHO_PICKUP_BY_TIME_RE.test(trimmed))
        return true;
    if (EXTERNAL_CLUB_FREE_TRIAL_RE.test(trimmed) &&
        !SCHOOL_PAYMENT_GUARD_RE.test(trimmed)) {
        return true;
    }
    const isUndated = meta ? !meta.date && !meta.deadline : true;
    if (isUndated && UNDATED_RSVP_POSTER_TITLE_RE.test(trimmed))
        return true;
    return false;
}
const CONSENT_VERB_ALT = "registr[eé]r(?:e)?|afgive?|give|udfylde?|indsende?|upload(?:e|es)?|underskrive?|godkende?|bekræfte?";
const CONSENT_OBJ_ALT = String.raw `\p{L}*samtykke\w*`;
const CONSENT_PARENT_WRAPPER = String.raw `(?:(?:vi\s+(?:vil\s+)?)?bede(?:r|s)?\s+(?:dig|jer|forældre(?:ne)?|alle)\s+(?:om\s+)?(?:at\s+)?|(?:du|i|man|forældre(?:ne)?)\s+(?:skal|bedes)\s+(?:(?:at|gerne|snarest|hurtigst\s+mulig[t]?)\s+)*|husk\s+(?:(?:gerne|at)\s+)*|venligst\s+)`;
const CONSENT_URGENCY_PORTAL = String.raw `(?:hurtigst\s+mulig[t]?|snarest(?:\s+mulig[t]?)?|senest|inden${UB_END}|før${UB_END}|frist\w*|mitid|på\s+aula|via\s+aula|(?:\p{L}|[a-z0-9-])+\.dk)${UB_END}`;
const CONSENT_NON_PARENT_GUARD = String.raw `(?![^\n.!?]*(?:${UB_START}(?:guide|vejledning)\s+til${UB_END}|${UB_START}(?:der|som|barnet|eleven|eleverne|børn|børnene)(?:\s+selv)?\s+skal${UB_END}))`;
/** Pattern matching explicit parent-directed consent requests while excluding municipal collection and third-person guides. */
export const EXPLICIT_CONSENT_REQUEST_SOURCE = [
    `${UB_START}${CONSENT_PARENT_WRAPPER}(?:${CONSENT_VERB_ALT})${UB_END}${SAME_SENT}{0,55}${CONSENT_OBJ_ALT}${UB_END}`,
    String.raw `(?:^|[.!?\n]\s*)${CONSENT_NON_PARENT_GUARD}(?:${SAME_SENT}{0,40}?${UB_START})?(?:${CONSENT_VERB_ALT})${UB_END}${SAME_SENT}{0,55}${CONSENT_OBJ_ALT}${UB_END}${SAME_SENT}{0,55}${UB_START}${CONSENT_URGENCY_PORTAL}`,
].join("|");
const EXPLICIT_CONSENT_REQUEST_RE = ubRegExp(EXPLICIT_CONSENT_REQUEST_SOURCE, "i");
/** True when text explicitly asks parents to register, give, sign, or approve consent (`samtykke`). */
export function hasExplicitConsentRequest(text) {
    return EXPLICIT_CONSENT_REQUEST_RE.test(text);
}
const SUPPORT_CONTACT_BOILERPLATE_RE = ubRegExp([
    String.raw `${UB_START}er\s+(?:du|i|man)\s+(?:altid\s+|meget\s+)?velkom(?:men|ne)\s+til\s+at\s+(?:kontakte|skrive\s+til|ringe\s+til|henvende\s+(?:dig|jer)\s+til)\s+(?:os|mig|support\w*|skolen|kontoret)${UB_END}`,
    String.raw `${UB_START}(?:har\s+(?:du|i)|ved)\s+(?:evt\.?\s+)?sp[øo]rgsm[åaä]l\w*[\s,.:;-]{0,25}(?:er\s+(?:du|i|man)\s+(?:altid\s+|meget\s+)?velkom(?:men|ne)\s+til|kontakt(?:e)?\s+os)${UB_END}`,
    String.raw `${UB_START}kontakt(?:e)?\s+os\s+(?:enten\s+)?(?:skrift\w*|på\s+mail|pr\.?\s*telefon)${UB_END}`,
].join("|"), "i");
const SUPPORT_ACTION_SAFETY_GUARD_RE = ubRegExp(`${wordWrap([
    "husk",
    "medbring\\w*",
    "senest",
    "deadline",
    "sidste\\s+frist",
    "tilmelding\\w*",
    "mobilepay",
    "klassekasse\\w*",
    "indbetal\\w*",
    "aflyst",
    "aflysning",
    "lukket",
    "udflugt",
    "ekskursion",
    "lejrskole",
    "fødselsdag",
    "foedselsdag",
    "giv(?:e)?\\s+(?:[\\p{L}\\d]+\\s+){0,2}besked",
    "meld(?:e)?\\s+(?:tilbage|afbud)",
    "svar\\s+udbedes",
]).source}|${UB_START}s\\.?\\s*u(?=\\.|:|\\s|$)|(?<![\\p{L}\\d]|\\d\\.)\\d{1,5}(?:[,.]\\d{2})?\\s*(?:,-|kr\\.?|dkk)${UB_END}`, "i");
/** Filters generic helpdesk/support contact invitations ("Har du spørgsmål, er du velkommen til at kontakte os..."). */
export function isSupportContactBoilerplateNoise(text) {
    if (!text || !SUPPORT_CONTACT_BOILERPLATE_RE.test(text))
        return false;
    if (SUPPORT_ACTION_SAFETY_GUARD_RE.test(text))
        return false;
    return !hasExplicitConsentRequest(text);
}
