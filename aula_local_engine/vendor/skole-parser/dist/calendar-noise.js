import { hasAssignmentHandinCue } from "./action-cues.js";
import { diffDaysIso, extractDeadlineFromText } from "./danish-date.js";
import { isBioExcursionText } from "./skema-rules.js";
import { hasProseEventOrClosureCue, isStandingPolicyRule, } from "./standing-rule-guard.js";
import { hasTimedOrDatedThemeDayCue } from "./themeday-and-prep-rules.js";
import { UB_END, UB_START, ubRegExp, ubWrap, wordWrap, } from "./unicode-boundary.js";
export const DEFAULT_CALENDAR_LOOKAHEAD_DAYS = 45;
export const IN_SCHOOL_VISITOR_RE = ubRegExp(String.raw `${UB_START}(?:besøg\s+af\s+(?:studerende|forfatter|teater|politi|brandvæsen)${UB_END}|studerende\s+fra(?=\s)|foregår\s+i\s+skoletiden${UB_END}|spiller\s+koncert\s+for\s+os${UB_END}|vi\s+skal\s+se\s+(?:\d\.?\s*klass\w*\s+gå\s+lucia|.*(?:teater|forestilling|optræde))${UB_END})`, "i");
export const HARD_FUTURE_ACTION_RE = wordWrap([
    "husk",
    "medbring\\w*",
    "medbragt",
    "senest",
    "inden\\s+(?:kl\\.?|d\\.?|\\d|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|i\\s+morgen|weekenden|udgangen|ferien|jul|påske|sommer)",
    "sidste\\s+frist",
    "deadline",
    "afleveres\\s+(?:senest|inden|d\\.?|\\d|mandag|tirsdag|onsdag|torsdag|fredag)",
    "mobilepay",
    "klassekasse",
    "aflyst",
    "ingen\\s+idræt",
    "lukket",
    "book(?:e)?\\s+(?:tid\\s+til\\s+)?skole-?hjem",
    "ferie-?registrering",
    "su(?=\\.|$|\\s)",
]);
const CALENDAR_HOLIDAY_FYI_RE = ubRegExp(String.raw `^\s*(?:ferie\/fri|juleferie|vinterferie|påskeferie|efterårsferie|sommerferie|kr\.?\s*himmelfartsdag|fridag\s+efter\s+kr\.?\s*himmelfartsdag|2\.?\s*pinsedag|sidste\s+skoledag(?:\s+.*)?|sfo\s+er\s+åben|(?:fordybelses|tema|emne|projekt)-?uge${UB_END}.*|klasserådsmøde${UB_END}.*|(?:\d{4}-\d{2}-\d{2}\s*[·:-]\s*)?generelt\s+om\s+ugen(?:\s*[-–:]\s*(?:for\s+)?uge\s*\d{1,2})?)\s*\.?\s*$`, "i");
const ACTIONABLE_CALENDAR_RE = wordWrap([
    "tur|udflugt|lejrskole|ekskursion|fagdag\\s+ud\\s+af\\s+huset|ud\\s+af\\s+huset",
    "(?:vi\\s+)?tager\\s+(?:bussen|toget)",
    "tager\\s+(?:bus|tog)\\s+til",
    "cykle\\w*\\s+rundt",
    "besøg(?:er)?\\s+(?:i|på)",
    "besøg\\s+af\\s+forældre",
    "\\p{L}*museum|\\p{L}*museet|naturcent\\w*|naturskol\\w*",
    "\\p{L}*gudstjeneste\\w*",
    "(?:i|til)\\s+\\p{L}*kirke(?:n)?",
    "julekoncert\\w*|lucia(?:\\s*optog\\w*)?|slå(?:et|s)\\s+sammen",
    "aftenåbning\\w*|aftenpasning\\w*|aften-?åben",
    "glemt(?:e)?\\s+(?:tøj|sager|ting)|glemtekass\\w*|tømning\\s+af\\s+glemt",
    "lukket|pædagogisk\\s+dag|erstatningsfri\\w*|aflyst",
    "ingen\\s+(?:idræt|svømning|gymnastik|udeskole|bibliotek\\w*|mini-?bib\\w*|bio(?:graf\\w*)?)",
    "salatbar",
    "kantine",
    "skolebod",
    "tidligt\\s+fri",
    "kort\\s+skoledag",
    "juleklip\\w*",
    "bedsteforældre",
    "forældrehygge",
    "forældrefest",
    "forældremøde\\w*",
    "skolefest",
    "sommerfest",
    "klassefest",
    "påskearrangement",
    "trivselsarrangement",
    "fødselsdag",
    "foedselsdag",
    "husk",
    "medbring",
    "frist",
    "deadline",
    "tilmelding",
    "su(?=\\.|$|\\s)",
    "mobilepay",
    "\\d+\\s*(?:,-|kr\\.?)",
    "seddel",
    "book(?:e)?",
    "idrætstøj",
    "svømmetøj",
    "badetøj",
    "skiftetøj",
    "regntøj",
    "madpakke",
    "månedsopgave",
    "gå-?selv",
]);
export const CALENDAR_MEETING_RE = wordWrap([
    "skole[/-]hjem(?:\\s*-?\\s*samtal\\w*)?",
    "forældremøde\\w*",
    "forældresamtal\\w*",
]);
const MERE_INFO_PLACEHOLDER_RE = ubRegExp(`${UB_START}(?:(?:mere|nærmere|yderligere)\\s+(?:info(?:rmation)?|besked|program)|(?:endelig(?:t)?\\s+)?(?:tidspunkt|program|dato|plan)|(?:officiel\\s+)?indbydelse)${UB_END}[^.!?\\n]{0,40}${ubWrap("følger|kommer|tilgår|sendes|udsendes|meldes\\s+ud")}`, "i");
const TENTATIVE_SAVE_DATE_RE = ubRegExp([
    `${UB_START}foreløbig(?:t)?${UB_END}`,
    ubWrap("(?:vi|jeg)\\s+vender\\s+tilbage"),
    ubWrap("dato(?:en)?\\s+er\\s+(?:endnu\\s+)?ikke\\s+(?:endelig|fastlagt|sikker)"),
    `${UB_START}sæt\\s+kryds\\s+i\\s+(?:januar|februar|marts|april|maj|juni|juli|august|september|oktober|november|december|kalenderen)${UB_END}[^!?\\n]{0,140}${ubWrap("(?:vi\\s+)?planlægger(?:\\s+(?:vi|klassen|skolen))?|planlægges")}`,
].join("|"), "i");
const TRAILING_MERE_INFO_RE = ubRegExp([
    String.raw `${ubWrap("(?:yderligere|nærmere|mere)\\s+(?:info(?:rmation)?|besked|program|detaljer)")}[^.!?\n]{0,60}$`,
    String.raw `${ubWrap("(?:vi|jeg)\\s+vender\\s+tilbage")}[^.!?\n]{0,70}`,
].join("|"), "gi");
const CONCRETE_CALENDAR_PREP_RE = wordWrap([
    "medbring\\w*",
    "medbragt",
    "pak(?:ke)?",
    "tage?\\s+[\\p{L}\\d]+\\s+med",
    "have\\s+[\\p{L}\\d]+\\s+med",
    "skiftetøj",
    "idrætstøj",
    "gymnastiktøj",
    "svømmetøj",
    "badetøj",
    "håndklæde",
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
    "passer",
    "lineal",
    "lommeregner",
    "ordbog",
    "genbrugsmaterialer",
    "mælkekarton\\w*",
    "toiletrull\\w*",
    "æggebakk\\w*",
    "guf",
    "ekstra\\s+stol",
    "skål",
    "ske",
    "krus",
    "gå-?selv",
    "aflyst",
    "aflysning",
    "lukket",
    "pædagogisk\\s+dag",
    "erstatningsfri\\w*",
    "tidligt\\s+fri",
    "kort\\s+skoledag",
    "ingen\\s+(?:idræt|svømning|gymnastik|udeskole|bibliotek\\w*|mini-?bib\\w*)",
    "skemaændring",
    "senest",
    "inden\\s+(?:kl\\.?|d\\.?|\\d|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|i\\s+morgen|weekenden|udgangen|ferien|jul|påske|sommer)",
    "sidste\\s+frist",
    "deadline",
    "afleveres",
    "su(?=\\.|$|\\s)",
    "tilmelding",
    "indskrivning",
    "book(?:e)?",
    "ferie-?registrering",
    "mobilepay",
    "klassekasse",
    "indbetal\\w*",
    "betal(?:es)?",
    "sms",
    "ring(?:e)?\\s+(?:til|på)",
    "skriv(?:e)?\\s+(?:meget\\s+)?(?:gerne\\s+)?(?:[\\p{L}\\d]+\\s+){0,2}(?:til\\s+(?:os|mig|lærer\\w*|pædagog\\w*|kontoret|sfo|klassen)|i\\s+aula|på\\s+aula)",
    "giv(?:e)?\\s+(?:os\\s+|mig\\s+)?besked",
    "meld(?:e)?\\s+(?:tilbage|afbud|fra|jer)",
    "\\d{1,5}\\s*(?:,-|kr\\.?|dkk)",
    "\\d{8}",
]);
const SKOLE_HJEM_SAMTALE_RE = wordWrap(["skole-?hjem-?samtaler?"]);
const SKOLE_HJEM_ACTION_RE = wordWrap(["book", "frist", "senest", "tilmeld"]);
const HUSK_WORD_RE = wordWrap(["husk"]);
const HVIS_NOT_POSSIBLE_RE = wordWrap([
    "hvis\\s+det\\s+ikke\\s+(?:har\\s+været|er)\\s+muligt\\s+at",
]);
const HVIS_WORD_RE = wordWrap(["hvis"]);
const MEGET_GERNE_RE = wordWrap(["meget\\s+gerne"]);
/** Returns true for "mere info følger" / tentative "foreløbigt" save-the-dates lacking concrete prep. */
export function isSaveTheDateMereInfo(text) {
    if (!MERE_INFO_PLACEHOLDER_RE.test(text) &&
        !TENTATIVE_SAVE_DATE_RE.test(text)) {
        return false;
    }
    const withoutPlaceholder = text
        .replace(TRAILING_MERE_INFO_RE, " ")
        .replace(MERE_INFO_PLACEHOLDER_RE, " ");
    return (!CONCRETE_CALENDAR_PREP_RE.test(withoutPlaceholder) &&
        !hasAssignmentHandinCue(withoutPlaceholder));
}
/** Filters calendar titles so only actionable, non-placeholder entries within horizon surface. */
export function isActionableCalendarEntry(text, options) {
    const trimmed = text.trim();
    if (trimmed.length < 3)
        return false;
    if (IN_SCHOOL_VISITOR_RE.test(trimmed) &&
        !HARD_FUTURE_ACTION_RE.test(trimmed)) {
        return false;
    }
    if (CALENDAR_HOLIDAY_FYI_RE.test(trimmed))
        return false;
    if (SKOLE_HJEM_SAMTALE_RE.test(trimmed) &&
        !SKOLE_HJEM_ACTION_RE.test(trimmed)) {
        return false;
    }
    if (isSaveTheDateMereInfo(trimmed))
        return false;
    if (isStandingPolicyRule(trimmed))
        return false;
    if (options?.dateIso &&
        options?.todayIso &&
        !isWithinCalendarHorizon(options.dateIso, options.todayIso, trimmed, options.maxLookaheadDays)) {
        return false;
    }
    return (ACTIONABLE_CALENDAR_RE.test(trimmed) ||
        hasAssignmentHandinCue(trimmed) ||
        isBioExcursionText(trimmed) ||
        hasProseEventOrClosureCue(trimmed) ||
        hasTimedOrDatedThemeDayCue(trimmed, Boolean(options?.dateIso)));
}
/** Keeps Skole-hjem-samtale / meetings across normal horizon and caps other calendar entries to `<= maxLookaheadDays`. */
export function isWithinCalendarHorizon(dateIso, todayIso, text, maxLookaheadDays = DEFAULT_CALENDAR_LOOKAHEAD_DAYS) {
    if (CALENDAR_MEETING_RE.test(text))
        return true;
    let diffDays;
    try {
        diffDays = diffDaysIso(dateIso, todayIso);
    }
    catch {
        return true;
    }
    if (diffDays <= maxLookaheadDays)
        return true;
    if (isSaveTheDateMereInfo(text))
        return false;
    const deadline = extractDeadlineFromText(text, todayIso);
    if (!deadline)
        return false;
    try {
        return diffDaysIso(deadline, todayIso) <= maxLookaheadDays;
    }
    catch {
        return false;
    }
}
const CONDITIONAL_REASSURANCE_PREVENTED_RE = ubRegExp(`${UB_START}hvis${UB_END}[^.!?]{0,140}${ubWrap("(?:er|bliver)\\s+(?:forhindret|forhindrede)|det\\s+ikke\\s+(?:har\\s+været|er)\\s+muligt\\s+at|ikke\\s+har\\s+(?:haft\\s+)?mulighed\\s+for|ikke\\s+har\\s+nået\\s+at|ikke\\s+(?:kan|når)\\s+(?:at\\s+)?(?:komme|deltage|være\\s+med|skaffe|finde|medbringe|købe|tage)")}`, "i");
const CONDITIONAL_REASSURANCE_SOOTHING_RE = wordWrap([
    "hygger\\s+vi(?:\\s+os)?(?:\\s+bare)?",
    "finder\\s+vi(?:\\s+bare)?\\s+ud\\s+af",
    "klarer\\s+vi(?:\\s+bare)?",
    "har\\s+vi\\s+(?:ekstra|nogle|et\\s+par|rigeligt|nok)",
    "låner\\s+vi",
    "deler\\s+vi",
    "er\\s+(?:man|du|i|alle)\\s+(?:også\\s+)?(?:meget\\s+)?velkommen\\s+til\\s+at",
    "gør\\s+det\\s+(?:slet\\s+)?(?:ikke|intet)",
    "er\\s+det\\s+helt\\s+(?:fint|ok|okay|i\\s+orden)",
    "behøver\\s+(?:man|du|i)\\s+ikke",
    "skal\\s+(?:man|du|i)\\s+ikke\\s+(?:bekymre|stresse|tænke)",
]);
const OPTIONAL_HAVE_AT_HOME_COND_RE = wordWrap([
    "hvis\\s+(?:man|i|du|eleverne|børnene|barnet|dit\\s+barn)\\s+(?:allerede\\s+|selv\\s+)?(?:har(?!\\s+lyst\\s+til\\s+(?:pakkeleg|at\\s+være\\s+med))|vil)",
    "har\\s+(?:man|i|du|eleverne|børnene|barnet|dit\\s+barn)",
]);
const OPTIONAL_HOME_QUALIFIER_RE = wordWrap([
    "(?:med\\s+)?hjemmefra",
    "derhjemme",
    "hjemme",
    "ekstra",
    "i\\s+forvejen",
    "liggende",
    "mulighed",
]);
const OPTIONAL_POLITE_INVITE_RE = wordWrap([
    "må\\s+(?:man|i|du|de|barnet|eleverne|børnene)\\s+(?:også\\s+)?(?:meget\\s+)?gerne",
    "kan\\s+(?:man|i|du|de|barnet|eleverne|børnene)\\s+(?:også\\s+)?(?:meget\\s+)?gerne",
    "er\\s+(?:man|i|du|alle)\\s+(?:også\\s+)?(?:meget\\s+)?velkommen\\s+til",
]);
const CONDITIONAL_MANDATORY_CORE_RE = wordWrap([
    "giv(?:e)?\\s+(?:[\\p{L}\\d]+\\s+){0,2}(?:besked|et\\s+praj)",
    "meld(?:e)?\\s+(?:tilbage|afbud|fra|jer)",
    "sig(?:e)?\\s+til",
    "afmeld\\w*",
    "aflys\\w*",
    "opdater(?:e)?\\s+(?:i\\s+)?aula",
    "kontakt(?:e)?\\s+(?:os|mig|lærer\\w*|pædagog\\w*|kontoret|sfo)",
    "skriv(?:e)?\\s+(?:meget\\s+)?(?:gerne\\s+)?(?:[\\p{L}\\d]+\\s+){0,2}(?:til\\s+(?:os|mig|lærer\\w*|pædagog\\w*|kontoret|sfo|klassen)|i\\s+aula|på\\s+aula)",
    "ring(?:e)?\\s+(?:til|på)",
    "book(?:e)?",
    "senest",
    "inden\\s+(?:kl\\.?|d\\.?|\\d|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|i\\s+morgen)",
    "sidste\\s+frist",
    "deadline",
    "su(?=\\.|$|\\s)",
    "tilmelding",
    "mobilepay",
    "klassekasse",
    "indbetal",
    "betal(?:es)?",
    `skal${UB_END}(?!\\s+(?:man|du|i)\\s+ikke${UB_END})[^.!?]{0,40}${UB_START}(?:medbring\\w*|(?:have|tage)${UB_END}[^.!?]{0,25}${UB_START}med|pakke|aflevere|deltage|betale|give\\s+besked|skrive|melde)`,
    "\\d{8}",
]);
/** Suppresses optional-if-you-have-it / prevented reassurance while keeping mandatory conditional instructions. */
export function isConditionalReassuranceNoise(text) {
    if (CONDITIONAL_MANDATORY_CORE_RE.test(text))
        return false;
    if (HUSK_WORD_RE.test(text) && !OPTIONAL_POLITE_INVITE_RE.test(text)) {
        return false;
    }
    if (HVIS_NOT_POSSIBLE_RE.test(text)) {
        return true;
    }
    if (CONDITIONAL_REASSURANCE_PREVENTED_RE.test(text))
        return true;
    if (HVIS_WORD_RE.test(text) &&
        CONDITIONAL_REASSURANCE_SOOTHING_RE.test(text)) {
        return true;
    }
    if (!OPTIONAL_HAVE_AT_HOME_COND_RE.test(text))
        return false;
    if (CONDITIONAL_REASSURANCE_SOOTHING_RE.test(text))
        return true;
    return (OPTIONAL_POLITE_INVITE_RE.test(text) &&
        (OPTIONAL_HOME_QUALIFIER_RE.test(text) || MEGET_GERNE_RE.test(text)));
}
