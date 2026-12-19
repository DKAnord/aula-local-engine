import { extractDanishPhone } from "./contact-extractors.js";
import { extractExplicitDates, extractMonthlyOrdinalPhrase, } from "./danish-date.js";
import { UB_END, UB_START, ubRegExp, ubWrap, wordWrap, } from "./unicode-boundary.js";
const COMPOUND_TUR_PREFIXES = [
    "cykel",
    "teater",
    "skov",
    "svømme",
    "bus",
    "tog",
    "gå",
    "løbe",
    "bio",
    "biograf",
    "zoo",
    "museums",
    "museum",
    "bondegårds",
    "strand",
    "skøjteløbs",
    "skøjte",
    "ski",
    "kælke",
    "kano",
    "lejr",
    "klasse",
    "udflugts",
    "hygge",
    "by",
    "heldags",
    "dags",
    "fakkel",
    "vinter",
    "sommer",
    "jule",
    "forårs",
    "efterårs",
    "bål",
    "vandre",
    "sejl",
    "fiske",
    "studie",
    "sfo-?",
].join("|");
const NESTED_TUR_TAILS = "(?:gå|teater|bål|skov|cykel|kano|udflugts|ekskursions)tur";
export const COMPOUND_TUR_SOURCE = `${UB_START}(?:${COMPOUND_TUR_PREFIXES})-?tur(?:en|e|ne)?${UB_END}|${UB_START}\\p{L}+${NESTED_TUR_TAILS}(?:en|e|ne)?${UB_END}|${UB_START}[a-zæøå]{2,}-tur(?:en|e|ne)?${UB_END}`;
export const COMPOUND_TUR_RE = ubRegExp(COMPOUND_TUR_SOURCE, "i");
export const EARLY_DISMISSAL_SOURCE = [
    ubWrap("tidligt\\s+fri"),
    ubWrap("(?:får|har)\\s+(?:alle\\s+)?(?:eleverne|børnene|indskolingen|mellemtrinnet|udskolingen|klassen|\\d{1,2}\\.?(?:\\s*[-–]\\s*\\d{1,2}\\.?)?\\s*klasse|hele\\s+skolen)\\s+fri"),
    ubWrap("(?:får|har)\\s+fri\\s+(?:allerede\\s+)?(?:kl\\.?\\s*\\d{1,2}|resten\\s+af\\s+dagen|tidlig\\w*)"),
    ubWrap("(?:skoledagen|skolen|undervisningen|eleverne|børnene|vi)\\s+slutter\\s+(?:allerede\\s+)?kl\\.?\\s*\\d{1,2}"),
    ubWrap("slutter\\s+(?:skoledagen\\s+|dagen\\s+)?allerede\\s+kl\\.?\\s*\\d{1,2}"),
    ubWrap("(?:lukker|slutter)\\s+(?:[\\p{L}\\d'.&–-]+\\s+){0,5}(?:tidligt|tidligere|allerede)\\s+kl\\.?\\s*\\d{1,2}"),
    ubWrap("slår\\s+dørene\\s+i\\s+(?:tidligt|allerede\\s+kl\\.?\\s*\\d{1,2}|kl\\.?\\s*\\d{1,2})"),
    ubWrap("møder\\s+(?:[\\p{L}\\d'.&–-]+\\s+){0,5}først\\s+kl\\.?\\s*\\d{1,2}"),
    ubWrap("lukker\\s+(?:tidligt|allerede\\s+kl\\.?\\s*\\d{1,2}|kl\\.?\\s*\\d{1,2}(?:[:.]\\d{2})?)"),
    ubWrap("kort\\s+skoledag"),
].join("|");
export const EARLY_DISMISSAL_RE = ubRegExp(EARLY_DISMISSAL_SOURCE, "i");
export const SCHOOL_CLOSURE_DAY_SOURCE = ubWrap("pædagogisk\\s+dag|skolefri(?:\\s+dag)?|erstatningsfri\\w*|lukkedag\\w*");
export const SCHOOL_CLOSURE_DAY_RE = ubRegExp(SCHOOL_CLOSURE_DAY_SOURCE, "i");
export const CAMP_RETURN_CUE_SOURCE = [
    ubWrap("hjemkomst\\w*|lejrtur\\w*"),
    `${UB_START}tilbage\\s+(?:på\\s+skolen|ved\\s+\\p{L}+|fra\\s+\\p{L}+)\\s+kl\\.?\\s*\\d`,
    `${UB_START}(?:bussen|toget|vi)\\s+er\\s+tilbage${UB_END}[^.!?\\n]{0,30}${UB_START}kl\\.?\\s*\\d`,
].join("|");
export const CAMP_RETURN_CUE_RE = ubRegExp(CAMP_RETURN_CUE_SOURCE, "i");
export const CLOSING_EVENT_SOURCE = ubWrap("juleafslutning\\w*|sommerafslutning\\w*|skoleafslutning\\w*|dimission\\w*");
export const CLOSING_EVENT_RE = ubRegExp(CLOSING_EVENT_SOURCE, "i");
export const PROSE_EVENT_CUE_SOURCE = [
    COMPOUND_TUR_SOURCE,
    EARLY_DISMISSAL_SOURCE,
    SCHOOL_CLOSURE_DAY_SOURCE,
    CAMP_RETURN_CUE_SOURCE,
    CLOSING_EVENT_SOURCE,
    ubWrap("hyggeaften(?:en)?|aftenåbning\\w*|aftenpasning\\w*|aften-?åben"),
].join("|");
const PROSE_EVENT_CUE_RE = ubRegExp(PROSE_EVENT_CUE_SOURCE, "i");
const SINGLE_WEEKDAY_RE = wordWrap([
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
const CONCRETE_PAY_RE = ubRegExp(String.raw `${UB_START}mobilepay${UB_END}|${UB_START}\d{1,5}(?:[,.]\d{2})?\s*(?:,-|kr\.?|dkk)(?=$|[^\p{L}\d_])`, "i");
const STANDING_POLICY_RES = [
    wordWrap([
        "altid",
        "dagligt",
        "til\\s+hverdag",
        "alle\\s+hverdage",
        "hver\\s+dag",
        "hver\\s+morgen",
    ]),
    wordWrap([
        "i\\s+(?:vinter|sommer)halvåret",
        "på\\s+skolefridage",
        "(?:før|inden|i)\\s+(?:skole)?ferier",
        "hver\\s+ferie",
    ]),
    wordWrap([
        "ligge[r]?\\s+(?:fast\\s+)?[^.!?\\n]{0,40}i\\s+garderoben",
        "hænge[r]?\\s+(?:fast\\s+)?på\\s+knagen",
        "(?:på|til)\\s+knagen(?:\\s+i\\s+garderoben)?",
        "opbevares\\s+i",
    ]),
    wordWrap([
        "(?:skrive?|sætte?)\\s+(?:tydeligt\\s+)?navn\\s+i",
        "navn\\s+i\\s+(?:alt|tøj|fodtøj|sko|madkasse|drikkedunk)",
    ]),
    wordWrap(["komme\\s*/\\s*gå(?:-?tider)?"]),
    wordWrap([
        "(?:er\\s+(?:naturligvis\\s+|desværre\\s+)?ikke|ikke)\\s+tilladt",
        "(?:må|skal)\\s+ikke\\s+medbringes",
        "behøver\\s+ikke\\s+(?:at\\s+)?medbringe",
        "forbudt",
        "generelle\\s+retningslinjer",
        "retningslinjer\\s+for",
        "medmindre\\s+andet\\s+er\\s+aftalt",
    ]),
    ubRegExp(String.raw `${UB_START}ikke\s+medbringes${UB_END}`, "i"),
    ubRegExp(String.raw `${UB_START}slik${UB_END}[^.!?\n]{0,30}${UB_START}sodavand${UB_END}`, "i"),
    ubRegExp(String.raw `${UB_START}høretelefoner${UB_END}[^.!?\n]{0,35}${UB_START}(?:ikke\s+(?:medbring\w*|med)|hver\s+(?:dag|morgen))${UB_END}`, "i"),
    ubRegExp(String.raw `${UB_START}opladet\s+(?:computer|chromebook|ipad|tablet)${UB_END}[^.!?\n]{0,45}${UB_START}hver\s+(?:dag|morgen)${UB_END}`, "i"),
    wordWrap([
        "vil\\s+(?:I\\s+)?altid\\s+blive\\s+informeret",
        "ved\\s+ture\\s+ud\\s+af\\s+huset",
    ]),
    ubRegExp(String.raw `${UB_START}badning${UB_END}[^.!?\n]{0,35}${UB_START}efter\s+idræt${UB_END}`, "i"),
    ubRegExp([
        String.raw `${UB_START}(?:alle|vores|sfo(?:'?ens)?|skolens|børnehavens|klassens)\s+arrangementer${UB_END}[^.!?\n]{0,80}(?:${UB_START}(?:med\s+undtagelse\s+af|bortset\s+fra|uden\s+(?:søskende|forældre|børn)|(?:er\s+)?(?:kun\s+)?for\s+(?:børn\w*|elever\w*|forældre|familier?|voksne)|gælder)${UB_END})`,
        String.raw `${UB_START}ved\s+alle\s+arrangementer${UB_END}`,
        String.raw `${UB_START}(?:med\s+undtagelse\s+af|bortset\s+fra)\s+(?:forældrehygge\w*|julehygge\w*|sommerfest\w*|juleklip\w*|forældrekaffe\w*|bedsteforældredag\w*|trivselsarrangement\w*|fællesspisning\w*|forældremøde\w*)${UB_END}`,
    ].join("|"), "i"),
    ubRegExp([
        String.raw `${UB_START}tjek(?:ke)?\s+(?:(?:jeres|deres|dit)\s+)?(?:(?:barns|barnets|børns|børnenes)\s+)?(?:skiftetøjs)?(?:kurv\w*|kasse\w*|garderobe\w*|hylde\w*)${UB_END}`,
        String.raw `${UB_START}skiftetøj\s+i\s+(?:kurv\w*|kasse\w*|garderob\w*|hyld\w*)${UB_END}`,
    ].join("|"), "i"),
    ubRegExp(String.raw `${UB_START}(?:holder\s+åbent|åbent\s+(?:bibliotek|hus)|åbningstid\w*)${UB_END}[^.!?\n]{0,60}(?:${UB_START}den\s+(?:første|sidste|[1-4]\.)\s+(?:man|tirs|ons|tors|fre|lør|søn)dag\s+i\s+(?:hver\s+)?måneden${UB_END}|${UB_START}hver\s+(?:man|tirs|ons|tors|fre|lør|søn)dag${UB_END})`, "i"),
    wordWrap("mærke\\s+[^.!?\\n]{1,45}\\s+med\\s+navn"),
    wordWrap("fortsat\\s+i\\s+(?:stuens|klassens|børnehavens|vuggestuens|sfo(?:'?ens)?)\\s+køleskab"),
    wordWrap(["plejer\\s+at", "husk\\s+generelt"]),
];
const WEEKLY_HABITUAL_DAY_RE = wordWrap("hver\\s+(?:anden\\s+)?(?:man|tirs|ons|tors|fre|lør|søn)dag|om\\s+(?:man|tirs|ons|tors|fre|lør|søn)dagen");
const RECURRING_WEEKDAY_RE = ubRegExp(String.raw `${UB_START}(?:(?:(?:den\s+)?(?:første|forste|anden|tredje|fjerde|sidste|[1-4]\.)\s+|hver\s+(?:anden\s+)?)(?:man|tirs|ons|tors|fre|lør|søn)dag(?:\s+i\s+(?:hver\s+)?(?:måned(?:en)?|mdr\.?))?|(?:(?:(?:hver|denne|næste|naeste)\s+)?måneds|månedens)\s+(?:første|forste|anden|tredje|fjerde|sidste|[1-4]\.)\s+(?:man|tirs|ons|tors|fre|lør|søn)dag)${UB_END}`, "gi");
const LIABILITY_DISCLAIMER_RE = ubRegExp(String.raw `${UB_START}(?:på\s+(?:(?:børnenes|elevernes|barnets|forældrenes|deres|jeres)\s+)?eget\s+ansvar|tager\s+(?:desværre\s+|heller\s+)?ikke\s+ansvar(?:\s+(?:for|i))?|på\s+forældrenes\s+(?:eget\s+)?ansvar)${UB_END}`, "i");
const LIABILITY_IMPERATIVE_EXEMPT_RE = wordWrap("husk|pak(?:ke)?|skal\\s+(?:have|tage)|medbring(?:e|er)?|aflyst|lukket|udflugt\\w*|lejrskole\\w*|senest|deadline|tilmelding|forældremøde\\w*|fødselsdag\\w*");
export const SPECIAL_BRING_DAY_SOURCE = ubWrap("legetøjsdag\\w*|bamsedag\\w*|cykeldag\\w*|løbehjulsdag\\w*|udklædningsdag\\w*|pyjamasdag\\w*|nattøjsdag\\w*");
export const SPECIAL_BRING_DAY_RE = ubRegExp(SPECIAL_BRING_DAY_SOURCE, "i");
const SPECIAL_BRING_COMPANION_PAIRS = [
    [wordWrap("legetøjsdag\\w*"), wordWrap("legetøj\\w*")],
    [wordWrap("bamsedag\\w*"), wordWrap("bamse\\w*")],
    [wordWrap("cykeldag\\w*"), wordWrap("cyk(?:el|len)\\w*")],
    [wordWrap("løbehjulsdag\\w*"), wordWrap("løbehjul\\w*")],
    [wordWrap("udklædningsdag\\w*"), wordWrap("udklædning\\w*|kostume\\w*")],
    [wordWrap("pyjamasdag\\w*"), wordWrap("pyjamas\\w*")],
    [wordWrap("nattøjsdag\\w*"), wordWrap("nattøj\\w*")],
];
/** Formats clean title for special bring-from-home days (e.g. "Legetøjsdag (sidste fredag i hver måned)"). */
export function buildSpecialBringDayTitle(segment) {
    const m = SPECIAL_BRING_DAY_RE.exec(segment);
    if (!m?.[0])
        return null;
    const word = m[0].trim();
    const dayTitle = word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    const monthly = extractMonthlyOrdinalPhrase(segment);
    if (monthly)
        return `${dayTitle} (${monthly})`;
    return segment.trim().length > 60 ? dayTitle : null;
}
/** True when a follow-up ONNX segment only repeats bringing the toy/item already covered by an extracted special-day item. */
export function isSpecialBringDayCovered(seg, existingText) {
    if (extractExplicitDates(seg, "2026-12-01").length > 0)
        return false;
    return SPECIAL_BRING_COMPANION_PAIRS.some(([dayRe, itemRe]) => dayRe.test(existingText) && itemRe.test(seg));
}
const UNANCHORED_UDGAR_RE = wordWrap(["udgår"]);
const COLD_WEATHER_STANDING_RE = ubRegExp([
    String.raw `(?:${UB_START}(?:kolde|kølige)\s+dage${UB_END}|${UB_START}koldere\s+vejr${UB_END}|${UB_START}(?:i|til)\s+frikvarter(?:et|ne|ene)${UB_END})[^.!?\n]{0,80}${UB_START}(?:ekstra\s+)?(?:trøje|cardigan|fleece|overtøj|varmt\s+tøj|skiftetøj|hue|vanter|handsker|sokker|lag)${UB_END}`,
    String.raw `${UB_START}(?:ekstra\s+)?(?:trøje|cardigan|fleece|overtøj|varmt\s+tøj|skiftetøj|hue|vanter|handsker|sokker|lag)${UB_END}[^.!?\n]{0,80}(?:${UB_START}(?:kolde|kølige)\s+dage${UB_END}|${UB_START}koldere\s+vejr${UB_END}|${UB_START}(?:i|til)\s+frikvarter(?:et|ne|ene)${UB_END})`,
].join("|"), "i");
const COLD_WEATHER_TRIP_EXEMPT_RE = wordWrap("tur(?:en)?|udflugt\\w*|lejrskole\\w*|ekskursion\\w*");
const CONTRABAND_ITEM_RE = wordWrap("slik|sodavand|chips|energidrik\\w*|søde\\s+sager|tyggegummi|mobil(?:telefon\\w*)?|telefon\\w*|elektronik\\w*|ipad\\w*|tablet\\w*|smartwatch\\w*|spillekonsol\\w*|høretelefon\\w*|legetøj\\w*|lommepenge");
const NEGATED_BRING_VERB_RE = ubRegExp([
    ubWrap("medbring(?:e|es)?\\s+ikke"),
    ubWrap(`tag\\s+ikke${UB_END}(?:[^.!?\\n]|\\.(?!\\s+[A-ZÆØÅ]|$)){0,45}${UB_START}med`),
    ubWrap(`(?:skal|må|behøver)\\s+(?:helst\\s+|desværre\\s+)?ikke\\s+(?:at\\s+)?(?:medbring\\w*|pakke\\w*|(?:have|tage)${UB_END}(?:[^.!?\\n]|\\.(?!\\s+[A-ZÆØÅ]|$)){0,30}${UB_START}med)`),
    ubWrap("ikke\\s+medbring\\w*"),
    ubWrap("ingen\\s+(?:slik|sodavand|chips|energidrik\\w*|mobil\\w*|telefon\\w*|elektronik\\w*|ipad\\w*|tablet\\w*|legetøj\\w*|lommepenge)"),
].join("|"), "i");
const STANDING_NEGATED_PACKING_EXEMPT_RE = wordWrap([
    "ingen\\s+(?:madpakke\\w*|idræt|svømning|gymnastik|udeskole)",
    "aflyst",
    "aflysning",
    "aflyses",
    "udgår",
    "tidligere",
    "tidligt\\s+fri",
    "lukker",
    "lukket",
    "erstatningsfri\\w*",
    "pædagogisk\\s+dag",
    "skemaændring",
]);
/** True when text anchors to an explicit date, single weekday, phone, MobilePay, or DKK amount. */
export function hasConcreteActionAnchor(text) {
    if (extractExplicitDates(text, "2026-11-30").length > 0)
        return true;
    if (SINGLE_WEEKDAY_RE.test(text.replace(RECURRING_WEEKDAY_RE, " "))) {
        return true;
    }
    if (CONCRETE_PAY_RE.test(text))
        return true;
    return extractDanishPhone(text) !== null;
}
/** Suppresses undated evergreen school/SFO standing rules without concrete date/weekday/payment anchors. */
export function isStandingPolicyRule(text) {
    const trimmed = text.trim();
    if (!trimmed)
        return false;
    if (hasConcreteActionAnchor(trimmed))
        return false;
    if (LIABILITY_DISCLAIMER_RE.test(trimmed) &&
        !LIABILITY_IMPERATIVE_EXEMPT_RE.test(trimmed)) {
        return true;
    }
    if (!COLD_WEATHER_TRIP_EXEMPT_RE.test(trimmed) &&
        COLD_WEATHER_STANDING_RE.test(trimmed)) {
        return true;
    }
    if (!STANDING_NEGATED_PACKING_EXEMPT_RE.test(trimmed) &&
        trimmed
            .split(/[.!?]+(?=\s|$)/)
            .some((part) => NEGATED_BRING_VERB_RE.test(part) && CONTRABAND_ITEM_RE.test(part))) {
        return true;
    }
    if (WEEKLY_HABITUAL_DAY_RE.test(trimmed) &&
        !SPECIAL_BRING_DAY_RE.test(trimmed)) {
        return true;
    }
    return STANDING_POLICY_RES.some((re) => re.test(trimmed));
}
/** True for Danish compound `-tur` excursion words (excluding false friends like kultur/natur/retur). */
export function hasCompoundTurExcursion(text) {
    return COMPOUND_TUR_RE.test(text);
}
/** True for early dismissal, altered school hours, pedagogical days, and closure days. */
export function isEarlyDismissalOrClosure(text) {
    return EARLY_DISMISSAL_RE.test(text) || SCHOOL_CLOSURE_DAY_RE.test(text);
}
/** True for undated cancellation phrases ("Klassetur udgår") lacking any concrete date, weekday, or payment anchor. */
export function isUnanchoredTripCancellation(text) {
    return UNANCHORED_UDGAR_RE.test(text) && !hasConcreteActionAnchor(text);
}
/** True for compound `-tur` words, early dismissals, pedagogical/closure days, camp returns, or closing events. */
export function hasProseEventOrClosureCue(text) {
    return PROSE_EVENT_CUE_RE.test(text);
}
