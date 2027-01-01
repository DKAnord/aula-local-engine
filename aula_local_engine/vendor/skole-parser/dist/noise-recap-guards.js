import { HARD_DEADLINE_RE } from "./action-cues.js";
import { HARD_FUTURE_ACTION_RE } from "./calendar-noise.js";
import { extractExplicitDates } from "./danish-date.js";
import { findTimeExpression } from "./ocr-clean.js";
import { isBioExcursionText, isCancellationText } from "./skema-rules.js";
import { isEarlyDismissalOrClosure } from "./standing-rule-guard.js";
import { UB_END, UB_START, ubRegExp, ubWrap, wordWrap, } from "./unicode-boundary.js";
export const COZY_NOISE_RE = wordWrap([
    "vi\\s+havde\\s+en\\s+(?:dejlig|god|hyggelig)",
    "tak\\s+for\\s+sidst",
    "tak\\s+for\\s+(?:beskeden|svaret|info|opdateringen)",
    "det\\s+er\\s+jeg\\s+(?:rigtig\\s+)?ked\\s+af\\s+at\\s+høre",
    "(?:vi|jeg)\\s+glæder\\s+(?:os|mig)\\s+til",
    "glæder\\s+(?:vi|jeg)\\s+(?:os|mig)\\s+til",
    "rigtig\\s+god\\s+weekend",
    "god\\s+ferie",
    "hilsen\\s+fra",
]);
export const UNIT_PRICE_LINE_RE = wordWrap([
    "\\d{1,4}(?:[.,]\\d{2})?\\s*(?:,-|kr\\.?|dkk)\\s*(?:pr\\.?\\s*|/\\s*)?(?:stk\\.?|pers\\.?|person(?:er)?|ps\\.?|pose|pk\\.?|pakke|glas|kop|flaske|portion)\\.?",
]);
export const UNIT_PRICE_OVERRIDE_RE = wordWrap([
    "mobilepay",
    "klassekasse",
    "senest",
    "inden\\s+(?:kl\\.?|d\\.?|\\d|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)",
    "sidste\\s+frist",
    "deadline",
    "indbetal",
]);
export const OPTIONAL_FLYER_RE = ubRegExp(`${UB_START}(?:julehjælp${UB_END}|ønsker\\s+du\\s+at\\s+søge${UB_END}|har\\s+du\\s+brug\\s+for\\s+.*hjælp${UB_END}|ansøgning\\s+om\\s+|ansøgningsskema${UB_END})`, "i");
export const BLANK_FORM_OCR_RE = ubRegExp(String.raw `${UB_START}navn\s*:[\s\S]{0,80}${UB_START}adresse\s*:[\s\S]{0,80}${UB_START}(?:telefon|tlf|e-?mail)\s*:`, "i");
const RECAP_SUBJECT = "(?:vi|de|børnene|eleverne|klassen|\\d{1,2}\\.?\\s*[a-zæøå])";
const RECAP_SUBJ_INV = "(?:vi|de|børnene|eleverne|klassen)";
const RECAP_ADV = "(?:\\s+(?:også|alle|igen(?:\\s+i\\s+år)?|rigtig|så|meget|lidt|bl\\.?a\\.?|helt|bare|næsten|lige|jo|derfor|sammen|i\\s+dag|hele\\s+ugen|i\\s+ugen|denne\\s+uge)){0,3}";
const RECAP_PARTICIPLE = "(?:hygget|spist|sunget|danset|leget|klippet|klistret|bagt|pyntet|snakket|talt|spillet|fejret|holdt|nydt|smagt|malet|tegnet|bygget|haft|været|lavet|øvet|læst|skrevet|arbejdet|kigget|set|hørt|gået|cyklet|badet|svømmet|løbet|besøgt|afholdt|drukket|taget\\s+imod|afleveret)";
const RECAP_PRETERITE = "(?:hyggede|spiste|sang|dansede|legede|klippede|klistrede|bagte|pyntede|snakkede|spillede|fejrede|holdt|nød|smagte|malede|tegnede|byggede|havde|lavede|øvede|besøgte|afholdt|afleverede)";
export const PAST_LOOKBACK_RE = ubRegExp([
    ubWrap("i\\s+går|sidste\\s+(?:uge|måneds?)|for\\s+nogle\\s+uger\\s+siden|i\\s+denne\\s+uge\\s+har\\s+vi|vi\\s+besøgte|vi\\s+har\\s+været|tilbageblik|(?:billeder|fotos|videoer|opslag|minder|hilsner)\\s+fra|(?:tusind(?:\\s+mange)?|mange|af\\s+hjertet)\\s+tak\\s+for|vi\\s+takker\\s+[\\s\\S]{0,30}\\s+for\\s+en\\s+(?:dejlig|god|hyggelig|skøn|fantastisk)|det\\s+har\\s+(?:simpelthen\\s+)?været\\s+en|der\\s+(?:var|blev)\\s+(?:købt|snoldet|hygget|arbejdet|leget|spist|sunget|danset|klippet|klistret|bagt|pyntet|fejret|afholdt|serveret|uddelt|delt\\s+ud)|har\\s+afholdt|har\\s+(?:han|hun)\\s+spist|får\\s+spist|spise\\s+sin\\s+madpakke|kan\\s+lide\\s+resten\\s+af\\s+sin\\s+madpakke|alle\\s+har\\s+afleveret|tak\\s+for(?:\\s+at\\s+(?:i|alle|eleverne|børnene|de))?\\s+(?:har\\s+afleveret|afleverede)"),
    ubWrap("i\\s+(?:mandags|tirsdags|onsdags|torsdags|fredags|lørdags|søndags|morges|formiddags|eftermiddags)"),
    `(?<!${UB_START}når\\s)(?<!${UB_START}hvis\\s)${UB_START}${RECAP_SUBJECT}\\s+har${RECAP_ADV}\\s+${RECAP_PARTICIPLE}${UB_END}`,
    `(?<!${UB_START}når\\s)(?<!${UB_START}hvis\\s)${UB_START}har\\s+${RECAP_SUBJ_INV}${RECAP_ADV}\\s+${RECAP_PARTICIPLE}${UB_END}`,
    `(?<!${UB_START}når\\s)(?<!${UB_START}hvis\\s)${UB_START}${RECAP_SUBJ_INV}\\s+(?:${RECAP_PRETERITE}|var)${UB_END}`,
    `(?<!${UB_START}hvis\\s)${UB_START}${RECAP_PRETERITE}\\s+${RECAP_SUBJ_INV}${UB_END}`,
    String.raw `${UB_START}har(?:\s+[\p{L}\d.]+){1,6}(?:\s*(?:,|og|samt)\s*[\p{L}\d.]+){0,4}\s+været\s+på\s+tur${UB_END}`,
    String.raw `${UB_START}(?:denne\s+uge\s+|i\s+denne\s+uge\s+|i\s+dag\s+)?har\s+det\s+været${UB_END}`,
    ubWrap("vel\\s*ov(?:er|et)st(?:å|aa)et"),
].join("|"), "i");
const OVERSTAAET_WORD_RE = wordWrap("(?:vel\\s*)?ov(?:er|et)st(?:å|aa)et");
const FUTURE_OVERSTAAET_COND_RE = ubRegExp(String.raw `${UB_START}(?:når|hvis|så\s+snart|inden|før|bliver|skal\s+være)${UB_END}[^.!?\n]{0,60}${UB_START}(?:vel\s*)?ov(?:er|et)st(?:å|aa)et${UB_END}`, "i");
/** True when text reports a completed event as `overstået` / typo `ovetstået` (excluding future conditionals). */
export function isPastEventOverstaaetRecap(text) {
    if (!OVERSTAAET_WORD_RE.test(text))
        return false;
    return !FUTURE_OVERSTAAET_COND_RE.test(text);
}
const FUTURE_SKAL_BRING_RE = ubRegExp(String.raw `${UB_START}skal\s+(?:(?!ikke${UB_END})[\p{L}\d]+\s+){0,3}(?:have|tage)${UB_END}[^.!?\n]{0,40}${UB_START}med${UB_END}`, "i");
const PAST_PAY_THANKS_RE = ubRegExp(String.raw `${UB_START}tak\s+for[\s\S]{0,45}indbetaling\w*`, "i");
const ACTIVE_PAY_BOX_RE = ubRegExp(String.raw `${UB_START}(?:box|boks)\s*[:#-]?\s*\d{4}`, "i");
const ACTIVE_PAY_VERB_RE = wordWrap("indbetal|betal|overfør");
/** True when text is a past-tense/completed-event recap with no hard future action cue. */
export function isPastRecapNoise(text) {
    if (PAST_PAY_THANKS_RE.test(text) &&
        !ACTIVE_PAY_BOX_RE.test(text) &&
        !HARD_DEADLINE_RE.test(text) &&
        !ACTIVE_PAY_VERB_RE.test(text))
        return true;
    return ((PAST_LOOKBACK_RE.test(text) || isPastEventOverstaaetRecap(text)) &&
        !HARD_FUTURE_ACTION_RE.test(text) &&
        !HARD_DEADLINE_RE.test(text) &&
        !FUTURE_SKAL_BRING_RE.test(text));
}
const CONVERSATIONAL_NO_NEWS_RE = ubRegExp([
    ubWrap("(?:har\\s+vi|vi\\s+har|er\\s+der|der\\s+er)\\s+(?:heller\\s+)?ikke\\s+(?:det\\s+(?:helt\\s+)?store|noget\\s+(?:særligt|nyt|på\\s+programmet))"),
    ubWrap("(?:ikke\\s+det\\s+(?:helt\\s+)?store|intet\\s+(?:særligt|nyt)|ikke\\s+så\\s+meget)\\s+(?:på\\s+programmet|at\\s+berette|at\\s+melde|i\\s+denne\\s+uge|denne\\s+uge)"),
    ubWrap("(?:ingen|intet)\\s+(?:særlige\\s+)?(?:beskeder|nyheder|planer|ændringer|særligt\\s+på\\s+programmet)"),
    ubWrap("alt\\s+(?:går|kører|er)\\s+(?:planmæssigt|som\\s+(?:det\\s+plejer|normalt|sædvanligt))"),
    ubWrap("almindelig\\s+(?:undervisning|skoledag|uge)\\s+uden\\s+(?:særlige|store)\\s+(?:ændringer|planer)"),
].join("|"), "i");
export const CONCRETE_PREP_OR_LOGISTICS_GUARD_RE = ubRegExp([
    wordWrap([
        "svømmetøj",
        "badetøj",
        "idrætstøj",
        "gymnastiktøj",
        "skiftetøj",
        "udetøj",
        "regntøj",
        "termotøj",
        "flyverdragt",
        "gummistøvler",
        "madpakke",
        "drikkedunk",
        "cykelhjelm",
        "kostume",
        "penalhus",
        "chromebook",
        "oplader",
        "biblioteksbøger\\w*",
        "konserves\\s*glas",
        "vinkelmåler",
        "tegnetrekant",
        "lineal",
        "lommeregner",
        "ordbog",
        "genbrugsmaterialer",
        "mælkekarton\\w*",
        "toiletrull\\w*",
        "æggebakk\\w*",
        "guf",
        "ekstra\\s+stol",
        "gå-?selv",
        "udflugt",
        "ekskursion",
        "lejrskole",
        "tilmeld\\w*",
        "afmeld\\w*",
        "indskrivning",
        "indbetal\\w*",
        "betal(?:es)?",
        "aflever\\w*",
        "svarfrist",
        "svar\\s+udbedes",
        "giv(?:e|er)?\\s+(?:gerne\\s+)?(?:os\\s+|mig\\s+)?besked",
        "meld(?:e)?\\s+(?:tilbage|afbud|fra|jer)",
        "skriv(?:e)?\\s+(?:meget\\s+)?(?:gerne\\s+)?(?:[\\p{L}\\d]+\\s+){0,2}(?:til\\s+(?:os|mig|lærer\\w*|pædagog\\w*|kontoret|sfo|klassen)|i\\s+aula|på\\s+aula)",
        "ring(?:e)?\\s+(?:til|på)",
        "book(?:e)?",
        "aflysning",
        "pædagogisk\\s+dag",
        "erstatningsfri\\w*",
        "tidligt\\s+fri",
        "kort\\s+skoledag",
        "skemaændring",
    ]).source,
    String.raw `${UB_START}skal\s+(?:(?!ikke${UB_END})[\p{L}\d]+\s+){0,3}(?:have|tage)${UB_END}[^.!?\n]{0,40}${UB_START}med${UB_END}`,
    String.raw `${UB_START}\d{1,5}(?:[,.]\d{2})?\s*(?:,-|kr\.?|dkk)(?=$|[^\p{L}\d_])`,
    String.raw `${UB_START}kl\.?\s*\d`,
    String.raw `${UB_START}\d{8}${UB_END}`,
    String.raw `https?:\/\/`,
].join("|"), "i");
const EXTRA_NO_NEWS_ACTION_GUARD_RE = wordWrap("tilmeld\\w*|afmeld\\w*|indbetal\\w*|betal\\w*|aflever\\w*|møde\\w*|samtale\\w*|arrangement\\w*");
const UNDATED_ANTICIPATION_RE = ubRegExp([
    ubWrap("(?:så\\s+er\\s+det\\s+(?:snart\\s+)?|snart\\s+er\\s+det\\s+|det\\s+er\\s+snart\\s+)tid\\s+til"),
    ubWrap("nu\\s+nærmer\\s+(?:tiden\\s+sig|[\\p{L}-]+\\s+sig)"),
    String.raw `${UB_START}(?:vi|jeg)\s+glæder\s+(?:os|mig)(?:\s+(?:alle(?:\s+sammen)?|så|meget|rigtig|virkelig|helt|jo|stadig|enormt)){0,4}(?:${UB_END}|(?:\s+(?:til|over))${UB_END})`,
    String.raw `${UB_START}glæder\s+(?:vi|jeg)\s+(?:os|mig)(?:\s+(?:alle(?:\s+sammen)?|så|meget|rigtig|virkelig|helt|jo|stadig|enormt)){0,4}(?:${UB_END}|(?:\s+(?:til|over))${UB_END})`,
    ubWrap("(?:vi|jeg)\\s+ser\\s+(?:[\\p{L}]+\\s+){0,2}frem\\s+til"),
].join("|"), "i");
/** True when text is a conversational no-news intro lacking concrete action, deadline, or event cues. */
export function isConversationalNoNewsIntro(text, hasConcreteCue = false) {
    if (!CONVERSATIONAL_NO_NEWS_RE.test(text))
        return false;
    return (!hasConcreteCue &&
        !HARD_FUTURE_ACTION_RE.test(text) &&
        !HARD_DEADLINE_RE.test(text) &&
        !EXTRA_NO_NEWS_ACTION_GUARD_RE.test(text) &&
        !CONCRETE_PREP_OR_LOGISTICS_GUARD_RE.test(text));
}
/** Suppresses pure undated anticipation openers lacking date, time, bring, payment, or RSVP/deadline cues. */
export function isUndatedCozyAnticipationNoise(text, meta) {
    if (!UNDATED_ANTICIPATION_RE.test(text))
        return false;
    if (meta?.date ||
        meta?.deadline ||
        meta?.timePlace ||
        meta?.rsvpPhone ||
        meta?.mobilePayBox ||
        (meta?.amountDkk !== null && meta?.amountDkk !== undefined) ||
        meta?.url) {
        return false;
    }
    if (extractExplicitDates(text, "2026-11-30").length > 0)
        return false;
    if (findTimeExpression(text) !== null)
        return false;
    return (!HARD_FUTURE_ACTION_RE.test(text) &&
        !HARD_DEADLINE_RE.test(text) &&
        !CONCRETE_PREP_OR_LOGISTICS_GUARD_RE.test(text));
}
const GIFT_CAP_AFTER_RE = ubRegExp(String.raw `${UB_START}(?:gave|pakke(?:leg)?)\w*[^.!?]{0,75}?(?:(?:på|til|for|af)\s+|\(\s*)?(?:(?:maks\.?|max\.?|højst|op\s+til|under|ca\.?|omkring|mellem|fra)\s*(?:\d{1,4}\s*(?:[-–]|til)\s*)?|\d{1,4}\s*(?:[-–]|til)\s*)\d{1,4}(?:[,.]\d{2})?\s*(?:,-|kr\.?|dkk)(?=$|[^\p{L}\d_])\)?|${UB_START}(?:gave|pakke)(?!leg)\w*\s+(?:på|til)\s+(?:\d{1,3}\s*(?:[-–]|til)\s*)?\d{1,3}(?:[,.]\d{2})?\s*(?:,-|kr\.?|dkk)(?=$|[^\p{L}\d_])`, "gi");
const GIFT_CAP_BEFORE_RE = ubRegExp(String.raw `(?:${UB_START}(?:maks\.?|max\.?|højst|op\s+til)\s*\d{1,4}(?:[,.]\d{2})?\s*(?:,-|kr\.?|dkk)[^.!?\n]{0,35}(?:gave|pakke(?:leg)?)\w*${UB_END}|${UB_START}(?:maks\.?|max\.?|højst|op\s+til)\s*(?:gave|pakke(?:leg)?)\w*\s*(?:(?:på|er)\s+|:\s*)?\d{1,4}(?:[,.]\d{2})?\s*(?:,-|kr\.?|dkk)(?=$|[^\p{L}\d_]))`, "gi");
const PAYMENT_CONTEXT_BEFORE_RE = wordWrap([
    "indbetal\\w*",
    "betal\\w*",
    "overfør\\w*",
    "mobilepay",
    "klassekasse\\w*",
]);
const PAYMENT_CONTEXT_AFTER_RE = ubRegExp(String.raw `${UB_START}(?:mobilepay|(?:box|boks)\s*[:#-]?\s*\d{4})`, "i");
/** Strips gift-exchange price caps (e.g. "gave på maks 20 kr til pakkeleg") when not tied to a payment demand. */
export function stripGiftBudgetCaps(text) {
    const blankIfGiftCap = (match, offset, full) => {
        const before = full.slice(Math.max(0, offset - 28), offset);
        const after = full.slice(offset + match.length, offset + match.length + 32);
        if (PAYMENT_CONTEXT_BEFORE_RE.test(before) ||
            PAYMENT_CONTEXT_AFTER_RE.test(after)) {
            return match;
        }
        return " ";
    };
    return text
        .replace(GIFT_CAP_AFTER_RE, blankIfGiftCap)
        .replace(GIFT_CAP_BEFORE_RE, blankIfGiftCap);
}
const VIKAR_MENTION_RE = wordWrap(["vikar\\w*"]);
const VIKAR_TIME_CHANGE_RE = wordWrap([
    "flyttet",
    "ændret\\s+(?:mødetid|sluttid|tid)",
    "(?:møder|starter|slutter|får\\s+fri|lukker|afhentes)\\s+(?:først\\s+|allerede\\s+)?(?:senere|tidligere|kl\\.?\\s*\\d)",
]);
/** Filters pure substitute-teacher staffing FYIs that carry no concrete parent action or time change. */
export function isPureVikarStaffingNoise(text, hasActionCue, hasHardDeadline) {
    if (!VIKAR_MENTION_RE.test(text))
        return false;
    if (hasActionCue ||
        hasHardDeadline ||
        HARD_FUTURE_ACTION_RE.test(text) ||
        isBioExcursionText(text) ||
        isEarlyDismissalOrClosure(text) ||
        isCancellationText(text) ||
        VIKAR_TIME_CHANGE_RE.test(text)) {
        return false;
    }
    return true;
}
const CLASS_FUND_WORD_RE = wordWrap(["klassekasse\\w*", "indsamling\\w*"]);
const CLASS_FUND_STRIP_RE = wordWrap(["klassekasse\\w*", "indsamling\\w*"], "gi");
const PROCEEDS_TO_FUND_RE = ubRegExp([
    String.raw `${UB_START}(?:overskud\w*|salget|indtægt\w*)(?:\s+fra\s+[^.\n]{1,35})?\s+går\s+(?:direkte\s+|ubeskåret\s+)?til${UB_END}`,
    String.raw `${UB_START}købes\s+[^.\n]{0,50}kage${UB_END}`,
    String.raw `${UB_START}til\s+fordel\s+for\s+(?:klassekasse\w*|indsamling\w*)${UB_END}`,
].join("|"), "i");
const EXPLICIT_PARENT_PAYMENT_RE = ubRegExp([
    String.raw `${UB_START}indbetal\w*${UB_END}`,
    String.raw `${UB_START}betal\w*\s+(?:senest|via|på|\d)`,
    `${UB_START}mobilepay${UB_END}`,
    String.raw `${UB_START}(?:box|boks)\s*[:#-]?\s*\d{4}`,
    String.raw `${UB_START}\d{1,5}(?:[,.]\d{2})?\s*(?:,-|kr\.?|dkk)(?=$|[^\p{L}\d_])`,
].join("|"), "i");
const REPORTED_PROCEEDS_TOTAL_RE = /(?:gav|indbragte|samlede\s+ind|indtjente|overskud\w*\s+(?:blev|var|er|på))\s+(?:ca\.?\s*)?\d[\d.]*(?:,\d{2})?\s*(?:,-|kr\.?|dkk)(?=$|[^\p{L}\d_])/giu;
/** True when `klassekasse`/`indsamling` appears only as café/cake-sale proceeds without an explicit parent payment demand. */
export function isProceedsToClassFundOnly(text) {
    if (!CLASS_FUND_WORD_RE.test(text))
        return false;
    if (!PROCEEDS_TO_FUND_RE.test(text))
        return false;
    return !EXPLICIT_PARENT_PAYMENT_RE.test(text.replace(REPORTED_PROCEEDS_TOTAL_RE, " "));
}
/** Strips `klassekasse*`/`indsamling*` tokens when evaluating non-fund action cues. */
export function stripClassFundWords(text) {
    return text.replace(CLASS_FUND_STRIP_RE, " ");
}
/** True when a multi-line photo intro is an explicit past recap, cozy greeting, or no-news lead rather than a flyer title. */
export function isWarmRecapLeadNoise(text) {
    return (isPastRecapNoise(text) ||
        isConversationalNoNewsIntro(text) ||
        (COZY_NOISE_RE.test(text) && !HARD_FUTURE_ACTION_RE.test(text)));
}
