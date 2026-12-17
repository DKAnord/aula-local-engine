import { parseIsoParts } from "./danish-date.js";
import { isRoutineHomeworkExcursionLine, stripQuotedTitles, } from "./excursion-guards.js";
import { SOFT_CLOTHING_PREP_RE } from "./themeday-and-prep-rules.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
export const THEME_WEEK_RE = wordWrap("fordybelses-?uger?n?|tema-?uger?n?|emne-?uger?n?|projekt-?uger?n?");
const NEGATED_THEME_WEEK_RE = wordWrap("(?:ingen|ikke)\\s+(?:fordybelses-?uger?n?|tema-?uger?n?|emne-?uger?n?|projekt-?uger?n?)");
export const NON_PE_MOVEMENT_RE = wordWrap("bevægelse\\w*|bevægelsesbånd\\w*|bevægelsesrum\\w*|motion\\w*|sport\\w*");
export const PE_SUBJECT_RE = ubRegExp(`(?:idræt|${UB_START}idr${UB_END}|${UB_START}gymnastik${UB_END})`, "i");
export const PE_STRICT_SKEMA_RE = ubRegExp(`(?:idræt|${UB_START}idr${UB_END})`, "i");
export const PE_UGEPLAN_PRESENCE_RE = wordWrap("idræt\\w*|gymnastik\\w*|idrætstøj|gymnastiktøj|idr");
export const EXCURSION_CUE_RE = wordWrap("tur(?:\\s+(?:til|i|ud))?|på\\s+tur|udflugt\\w*|heldagsudflugt\\w*|ekskursion\\w*|lejrskole\\w*|fagdag\\s+ud\\s+af\\s+huset|ud\\s+af\\s+huset|(?:vi\\s+)?tager\\s+(?:bussen|toget)|(?:tager|kører\\s+med)\\s+(?:bus|tog)|besøg(?:er)?(?:\\s+(?:i|på))?\\s+[^\\n.!?]{0,25}(?:\\p{L}*museum|\\p{L}*museet|naturcent\\w*|naturskol\\w*)|\\p{L}*gudstjeneste\\w*|(?:skal|går|tager)\\s+(?:sammen\\s+)?(?:i|til)\\s+\\p{L}*kirke(?:n)?|cykle\\w*\\s+rundt|heldagstur");
const BIO_EXPLICIT_EXCURSION_RE = wordWrap("biograf\\w*|bio-?tur\\w*|julefilm|bio\\s*parken|byens\\s+bio|(?:i|til|på)\\s+bio");
const BIO_TIME_AFTER_RE = ubRegExp(String.raw `${UB_START}(bio)${UB_END}[^.!?\n]{0,24}(?:${UB_START}kl\.?\s*\d{1,2}(?:[:.]\d{2})?(?:\s*[-–]\s*\d{1,2}(?:[:.]\d{2})?)?|${UB_START}\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2})`, "i");
const BIO_TIME_BEFORE_RE = ubRegExp(String.raw `(?:${UB_START}kl\.?\s*\d{1,2}(?:[:.]\d{2})?(?:\s*[-–]\s*\d{1,2}(?:[:.]\d{2})?)?|${UB_START}\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2})[^.!?\n]{0,24}${UB_START}(bio)${UB_END}`, "i");
const BIO_RANGE_RE = /(\d{1,2})(?:[:.](\d{2}))?\s*[-–]\s*(\d{1,2})(?:[:.](\d{2}))?/;
function hasLongBioBlockOrNonCodeToken(snippet, bioToken) {
    if (bioToken !== "BIO")
        return true;
    const range = BIO_RANGE_RE.exec(snippet);
    if (!range?.[1] || !range[3])
        return false;
    const startMins = Number(range[1]) * 60 + Number(range[2] ?? "0");
    const endMins = Number(range[3]) * 60 + Number(range[4] ?? "0");
    return endMins - startMins >= 105;
}
/** Recognizes cinema excursions (`Biograf`, `i bio`, `Bio 10:00-13:00`) while ignoring short `BIO` biology slots. */
export function isBioExcursionText(text) {
    const norm = text.replace(/\s+/g, " ").trim();
    if (!norm)
        return false;
    if (BIO_EXPLICIT_EXCURSION_RE.test(norm))
        return true;
    const after = BIO_TIME_AFTER_RE.exec(norm);
    if (after?.[1] && hasLongBioBlockOrNonCodeToken(after[0], after[1]))
        return true;
    const before = BIO_TIME_BEFORE_RE.exec(norm);
    return Boolean(before?.[1] && hasLongBioBlockOrNonCodeToken(before[0], before[1]));
}
const EXCURSION_INVALID_RE = wordWrap("i\\s+går|sidste\\s+uge|har\\s+været\\s+på\\s+tur|vi\\s+takker|aflyst|aflysning|aflyser|ingen\\s+(?:tur|udflugt|ekskursion|lejrskole|bio(?:graf\\w*)?)");
const FOOD_CLOSURE_RE = ubRegExp(String.raw `(?:salatbar\w*|kantine\w*|skolebod\w*|madordning\w*|madbod\w*|diner\w*)\s+(?:er\s+)?lukket${UB_END}`, "gi");
const HOLIDAY_ADMIN_RE = wordWrap("ferie-?registrering\\w*|(?:til|inden|før|efter)\\s+(?:jule|vinter|påske|efterårs|sommer)?ferien?|(?:rigtig\\s+|en\\s+)?(?:god|dejlig|skøn|glædelig)\\s+(?:jule|vinter|påske|efterårs|sommer)?ferie\\w*|(?:tilmelding|indskrivning|pasning)\\s+(?:til|i|for)\\s+(?:jule|vinter|påske|efterårs|sommer)?ferie\\w*", "gi");
const DAY_OFF_RE = ubRegExp(String.raw `${UB_START}(?:erstatningsfri\w*|fridag\w*|skolefri|pædagogisk\s+dag|ferie\/fri|helligdag\w*|lukkedag\w*|juleaften(?:sdag)?|(?:1\.|2\.|første|anden)\s*juledag|nytårsaften(?:sdag)?|(?:1\.?\s*)?nytårsdag|skærtorsdag|langfredag|(?:2\.|anden)?\s*påskedag|(?:kr\.?|kristi)\s*himmelfart(?:sdag)?|(?:2\.|anden)?\s*pinsedag|grundlovsdag|ingen\s+(?:skole|undervisning)|(?:jule|vinter|påske|efterårs|sommer)ferie${UB_END}|(?:holder|har|er\s+på)\s+ferie${UB_END}|(?:holder|har|får)\s+fri${UB_END}(?!\s*(?:kl\.?|tidlig))|fri\s+hele\s+dagen${UB_END}|(?:er\s+|meldt\s+)syg${UB_END}|lukket${UB_END}(?!\s+for\s+(?:tilmelding|bestilling|indskrivning)))|^\s*(?:ferie|fri|syg)${UB_END}(?!\s*(?:kl\.?|tidlig))`, "i");
const CANCEL_PHRASE_RE = wordWrap(`aflyst|aflysning|aflyses|ingen\\s+(?:idræt|svøm\\w*|gymnastik|udeskole|bibliotek\\w*|mini-?bib\\w*)|(?:skal|behøver|må)\\s+(?:alligevel\\s+|dog\\s+|heller\\s+)?ikke\\s+(?:længere\\s+|mere\\s+|alligevel\\s+)?(?:at\\s+)?(?:medbring\\w*|pakke\\w*|tages\\s+med|(?:have|tage)${UB_END}[^.!?\\n]{0,40}${UB_START}med|med(?=\\s|$|[.,!?]))|ikke\\s+(?:længere\\s+|alligevel\\s+)?(?:skal|behøver|må)\\s+(?:at\\s+)?(?:medbring\\w*|pakke\\w*|(?:have|tage)${UB_END}[^.!?\\n]{0,40}${UB_START}med)|ikke\\s+nødvendig[t]?\\s+(?:at\\s+)?(?:medbring\\w*|pakke\\w*)|slipper\\s+for\\s+(?:at\\s+)?(?:medbring\\w*|pakke\\w*)|medbring\\s+ikke|tag\\s+ikke${UB_END}[^.!?\\n]{0,30}${UB_START}med`);
export const BIBLIOTEK_SUBJECT_RE = wordWrap("bibliotek\\w*|mini-?bib\\w*|plc|pædagogisk\\s+læringscenter|skolebibliotek\\w*|bib");
export const BIBLIOTEK_KEYWORD_RE = wordWrap("bibliotek\\w*|mini-?bib\\w*|lånebøger\\w*|plc|pædagogisk\\s+læringscenter|skolebibliotek\\w*|bib");
export const LESSON_CANCEL_RE = wordWrap("aflyst\\w*|cancelled|ingen\\s+undervisning|udgår|lukket|fridag|ferie");
export const GEAR_RULE_SEEDS = [
    [
        "idraet",
        PE_SUBJECT_RE,
        ubRegExp(String.raw `(?:idræt|${UB_START}idr${UB_END}|gymnastik\w*|idrætstøj|gymnastiktøj)`, "i"),
        "Husk idrætstøj",
        "idræt",
    ],
    [
        "svoemning",
        /svøm/i,
        wordWrap("svøm\\w*|badetøj\\w*|svømmetøj\\w*"),
        "Husk badetøj og håndklæde",
        "svømning",
    ],
    [
        "udeskole",
        /udeskole/i,
        wordWrap("udeskole\\w*|udetøj\\w*|regntøj\\w*|termotøj\\w*|flyverdragt\\w*"),
        "Husk udetøj til udeskole",
        "udeskole",
    ],
    [
        "bibliotek",
        BIBLIOTEK_SUBJECT_RE,
        BIBLIOTEK_KEYWORD_RE,
        "Husk biblioteksbøger",
        "bibliotek",
    ],
];
const STUDENT_SCHOOLWORK_OR_BAG_RE = wordWrap("månede?sopgave\\w*|aflever(?:e|ing|es)?\\s+(?:af\\s+)?(?:\\p{L}*opgave\\w*|\\p{L}*stil(?:en|e|ene)?|\\p{L}*rapport\\w*|\\p{L}*projekt\\w*|\\p{L}*lektie\\w*)|matematik(?:opgave|aflevering)?\\w*|dansk(?:opgave|stil)\\w*|engelsk(?:opgave)?\\w*|stil|projekt(?:opgave)?\\w*|medbr(?:inge?|agt)|konserves\\s*glas|vinkelmåler|tegnetrekant|passer|lineal|chromebook|oplader|genbrugsmaterialer|mælkekarton\\w*|toiletrull\\w*|biblioteksbøger\\w*|idrætstøj|svømmetøj|badetøj|skiftetøj|gummistøvler");
const PARENT_ADMIN_CUE_RE = wordWrap("tilmeld\\w*|skriv(?:e|er)?\\s+(?:sig|jer|dig)\\s+på|mangler\\s+(?:kun\\s+|stadig\\s+|endnu\\s+)?(?:at\\s+blive\\s+udfyldt|at\\s+få\\s+udfyldt)|bestil\\w*|book\\w*|skole-?hjem|samtale\\w*|ferie-?registrering|su(?=\\.|$|\\s)|indskrivning|forældre(?:møde|fest|hygge)?|klassekasse|mobilepay");
const PHYSICAL_PACKING_RE = wordWrap("medbr(?:inge?|agt)\\w*|pak\\w*|skiftetøj|idrætstøj|gymnastiktøj|gymnastiksko|indesko|hjemmesko|sutsko|(?:gummi|vinter|regn)?støvler|svømmetøj|badetøj|håndklæde|udetøj|regntøj|termotøj|flyverdragt|hue[rn]?|vanter|handsker|solcreme|solhat|kasket|biblioteksbøger\\w*|(?:matematik|dansk|engelsk|tysk|fransk|musik|historie|natur|fag|læse|biblioteks|låne)bog(?:en)?|[a-zæøå]{3,}bøger(?:ne)?|konserves\\s*glas|glas|vinkelmåler|tegnetrekant|passer|lineal|lommeregner|ordbog|sangbog(?:en)?|mappe[rn]?|kontaktbog(?:en)?|underskrift\\w*|seddel|sedlen|chromebook|oplader|genbrugsmaterialer|mælkekarton\\w*|toiletrull\\w*|æggebakk\\w*|guf|frugt|madpakke|drikkedunk|kage[rn]?|boller|cykelhjelm|cykel|cyklen|løbehjul|kostume|udklædning\\w*|nissehue[rn]?|legetøj(?:et|sdag\\w*)?|bamse(?:[rn]?|dag\\w*)|cykeldag\\w*|løbehjulsdag\\w*|udklædningsdag\\w*|pyjamasdag\\w*|nattøjsdag\\w*|lommepenge|penge|penalhus|skoletaske|ekstra\\s+stol");
const HOMEWORK_LEKTIER_RE = wordWrap("lektie[rn]?|læsebogen|arbejdsbog|staveord|kopiark|læsetræning|månede?sopgave\\w*|matematikopgave\\w*|danskopgave\\w*|danskstil\\w*|engelskopgave\\w*|aflever(?:e|ing|es)?\\s+(?:af\\s+)?(?:\\p{L}*opgave\\w*|\\p{L}*stil(?:en|e|ene)?|\\p{L}*rapport\\w*|\\p{L}*projekt\\w*)|aflevering\\s+af\\s+boganmeldelse|boganmeldelse|fremlæggelse");
const GO_SELF_RE = wordWrap("gå-?selv");
const INGEN_IDRAET_RE = wordWrap("ingen\\s+idræt");
const CHILD_SPLIT_RE = ubRegExp(String.raw `\s*(?:&|,|\/|${UB_START}og${UB_END})\s*`, "i");
const EXPLICIT_PACK_VERB_RE = wordWrap(`medbr(?:inge?|agt)\\w*|pak\\w*|(?:have|tage)${UB_END}[^.!?\\n]{0,30}${UB_START}med`);
const ROUTINE_BOOK_RE = wordWrap("(?:læse|arbejds)bog(?:en)?", "gi");
/** Splits parent admin deadlines/payments from child bag-packing actions. */
export function classifyAudienceStream(action) {
    if (action.type === "betaling" ||
        action.type === "foedselsdag" ||
        action.rsvpPhone !== null ||
        action.mobilePayBox !== null ||
        action.amountDkk !== null) {
        return "parent_task";
    }
    if (action.type === "svarfrist") {
        const text = `${action.title} ${action.quote}`;
        if (STUDENT_SCHOOLWORK_OR_BAG_RE.test(text) &&
            !PARENT_ADMIN_CUE_RE.test(text)) {
            return "kid_packing";
        }
        return "parent_task";
    }
    return "kid_packing";
}
/**
 * Classifies how an extracted action should be marked done:
 * - "udfoert": parent admin/RSVP/payment/birthday or homework task
 * - "pakket": physical bag/wear item or timetable gear reminder
 * - "set": informational awareness item ("might need to know")
 */
export function resolveActionCompletionKind(action) {
    const text = `${action.title} ${action.quote}`;
    const cancelledOrNegated = isCancellationText(text) || INGEN_IDRAET_RE.test(text);
    const hasPackingCue = PHYSICAL_PACKING_RE.test(text) || SOFT_CLOTHING_PREP_RE.test(text);
    const isSvarfristBagPacking = action.type === "svarfrist" &&
        !cancelledOrNegated &&
        !PARENT_ADMIN_CUE_RE.test(text) &&
        hasPackingCue;
    if (action.type === "betaling" ||
        action.type === "foedselsdag" ||
        action.rsvpPhone !== null ||
        action.mobilePayBox !== null ||
        action.amountDkk !== null ||
        (action.type === "svarfrist" && !isSvarfristBagPacking) ||
        (action.type !== "aendring" &&
            (PARENT_ADMIN_CUE_RE.test(text) || isHomeworkLektierAction(action)))) {
        return "udfoert";
    }
    if (action.type !== "aendring" &&
        !cancelledOrNegated &&
        (hasPackingCue || action.source === "timetable")) {
        return "pakket";
    }
    return "set";
}
export function isThemeWeekText(text) {
    return THEME_WEEK_RE.test(text) && !NEGATED_THEME_WEEK_RE.test(text);
}
export function isExcursionText(text) {
    if (isRoutineHomeworkExcursionLine(text))
        return false;
    const unquoted = stripQuotedTitles(text);
    return ((EXCURSION_CUE_RE.test(unquoted) || isBioExcursionText(unquoted)) &&
        !EXCURSION_INVALID_RE.test(text));
}
export function isDayOffText(text) {
    const cleaned = text
        .replace(FOOD_CLOSURE_RE, " ")
        .replace(HOLIDAY_ADMIN_RE, " ");
    return DAY_OFF_RE.test(cleaned);
}
export function isCancellationText(text) {
    return CANCEL_PHRASE_RE.test(text);
}
/** True when a timetable lesson is cancelled via explicit flag or text marker. */
export function isCancelledTimetableLesson(lesson) {
    if (lesson.cancelled === true || lesson.isCancelled === true)
        return true;
    for (const field of [lesson.subject, lesson.note, lesson.rawTitle]) {
        if (!field?.trim())
            continue;
        const cleaned = field
            .replace(FOOD_CLOSURE_RE, " ")
            .replace(HOLIDAY_ADMIN_RE, " ");
        if (LESSON_CANCEL_RE.test(cleaned) || isCancellationText(cleaned))
            return true;
    }
    return false;
}
/** Matches single-child, multi-child ("Alma & Emil"), or unscoped child labels. */
export function actionMatchesChild(actionChild, targetChild) {
    const aClean = actionChild?.trim();
    const tClean = targetChild?.trim();
    if (!aClean || !tClean)
        return true;
    const tLow = tClean.toLowerCase();
    if (aClean.toLowerCase() === tLow)
        return true;
    return aClean
        .split(CHILD_SPLIT_RE)
        .map((tok) => tok.trim().toLowerCase())
        .filter(Boolean)
        .includes(tLow);
}
/** Computes ISO week string (e.g. "2026-W49") for any valid YYYY-MM-DD date. */
export function getIsoWeekForDate(isoDate) {
    const parts = parseIsoParts(isoDate);
    if (!parts)
        return null;
    const d = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
    return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}
export function isHomeworkLektierAction(action) {
    if (["aendring", "tur", "betaling", "foedselsdag"].includes(action.type))
        return false;
    const text = `${action.title} ${action.quote}`;
    if (GO_SELF_RE.test(`${text} ${action.timePlace ?? ""}`))
        return false;
    const packingCheck = EXPLICIT_PACK_VERB_RE.test(text)
        ? text
        : text.replace(ROUTINE_BOOK_RE, " ");
    return (!PHYSICAL_PACKING_RE.test(packingCheck) && HOMEWORK_LEKTIER_RE.test(text));
}
/** Priority rank on same date: 0=aendring, 1=tur, 2=Gå-selv, 3=husk/kid_packing, 4=admin, 5=lektier. */
export function getActionPriorityRank(action) {
    if (action.type === "aendring")
        return 0;
    if (action.type === "tur")
        return 1;
    if (GO_SELF_RE.test(`${action.title} ${action.quote} ${action.timePlace ?? ""}`))
        return 2;
    if (isHomeworkLektierAction(action))
        return 5;
    return action.type === "husk" ||
        classifyAudienceStream(action) === "kid_packing"
        ? 3
        : 4;
}
function getEffectiveSortDate(action, todayIso) {
    const dates = [action.date, action.deadline]
        .filter((d) => Boolean(d))
        .sort();
    if (dates.length === 0)
        return "9999-12-31";
    return ((todayIso ? dates.find((d) => d >= todayIso) : undefined) ??
        dates[0] ??
        "9999-12-31");
}
/** Sorts actions chronologically and prioritizes changes, trips, Gå-selv, and packing over homework. */
export function sortActionsByPriority(actions, todayIso) {
    return [...actions].sort((a, b) => {
        const [da, db] = [
            getEffectiveSortDate(a, todayIso),
            getEffectiveSortDate(b, todayIso),
        ];
        const dateCmp = da.localeCompare(db);
        if (dateCmp !== 0)
            return dateCmp;
        const rankCmp = getActionPriorityRank(a) - getActionPriorityRank(b);
        return rankCmp !== 0
            ? rankCmp
            : (a.deadline === da ? 0 : 1) - (b.deadline === db ? 0 : 1);
    });
}
