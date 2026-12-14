import { extractStemsFromText, stemDanishWord } from "./dedupe-helpers.js";
import { findTimeExpression } from "./ocr-clean.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
const FOLLOWUP_REMINDER_RE = wordWrap([
    "(?:vi\\s+)?mangler\\s+(?:stadig\\s+|fortsat\\s+)?(?:besked|svar|tilbagemelding|tilmelding|at\\s+høre\\s+fra)",
    "meld\\w*\\s+(?:meget\\s+)?(?:gerne\\s+)?(?:tilbage|ind)(?:\\s+(?:snarest|hurtigst|senest|inden|hvis|om))?",
    "giv\\w*\\s+(?:meget\\s+)?(?:gerne\\s+)?(?:besked|svar|lyd)(?:\\s+(?:snarest|hurtigst|senest|inden|tilbage|hvis|om))?",
    "(?:venlig\\s+|lille\\s+|kort\\s+)?(?:påmindelse|reminder|rykker|opfølgning)",
    "husk\\s+(?:at\\s+)?(?:melde\\s+(?:tilbage|jer\\s+til)|give\\s+besked|svare|tilmeld\\w*|s\\.?\\s*u\\.?)",
    "har\\s+(?:ikke\\s+|endnu\\s+ikke\\s+)?(?:fået|modtaget|hørt)\\s+(?:svar|besked|tilbagemelding|tilmelding)",
    "sidste\\s+(?:chance|frist)\\s+(?:for\\s+)?(?:tilmelding|svar|at\\s+melde)",
    "hører\\s+(?:meget\\s+)?gerne\\s+fra\\s+jer",
].join("|"));
const CHANGE_OR_CANCEL_RE = wordWrap("aflys\\w*|aflyst|udgår|lukket|flyttet|rykket|udsættes|udskudt|ændret|i\\s+stedet\\s+for|ny\\s+(?:tid|mødetid|dato|adresse|lokation|sted|mødested)|nyt\\s+(?:sted|tidspunkt|mødested)");
const PACKING_NOUN_RE = wordWrap("skiftetøj|idrætstøj|gymnastiktøj|gymnastiksko|indesko|hjemmesko|sutsko|(?:gummi|vinter|regn)?støvler|svømmetøj|badetøj|håndklæde|udetøj|regntøj|termotøj|flyverdragt|nissehue[rn]?|hue[rn]?|vanter|handsker|solcreme|solhat|kasket|biblioteksbøger\\w*|konserves\\s*glas|vinkelmåler|tegnetrekant|passer|lineal|lommeregner|ordbog|sangbog(?:en)?|chromebook|oplader|genbrugsmaterialer|mælkekarton\\w*|toiletrull\\w*|æggebakk\\w*|guf|frugt|madpakke|drikkedunk|kage[rn]?|boller|cykelhjelm|cykel|cyklen|løbehjul|kostume|udklædning\\w*|legetøj(?:et)?|bamse[rn]?|lommepenge|penalhus|skoletaske|skål(?:e|en)?|ske(?:er|en)?|krus|tallerken\\w*|tæppe[rt]?|pakkelegsgave\\w*|gave[rn]?|stol(?:e|en)?", "gi");
const EXPLICIT_BRING_CLAUSE_RE = ubRegExp(`${UB_START}(?:medbr(?:inge?|agt)\\w*\\s+([^.!?\\n]{2,45})|(?:tag(?:e)?|skal\\s+have)\\s+([^.!?\\n]{2,35})\\s+med)${UB_END}`, "gi");
const EVENT_DOMAIN_RE = wordWrap("skole-?hjem|feriepasning|ferie-?registrering|fødselsdag|foedselsdag|svømning|idræt|lejrskole|klassekasse|morgenmad|skolefoto|fotograf|forældremøde|julehygge|juleklip|julefrokost|skolefest|lucia|skovtur|skøjtehal|biograf|klassefest|trivselsarrangement", "gi");
const BRING_STOPWORDS = new Set("alle aften bare barnet besked børn børnene deres eftermiddag egen eget egne ekstra eller formiddag fortsat fredag gerne godt have hele humør husk hvis inden jeres kommer lidt lille lørdag mandag medbringe meget mere nogen noget også onsdag samt senest skal smil snarest stadig svar søndag tage tilbage tilbagemelding tilmelding tirsdag torsdag vores".split(" "));
const KL_PREFIX_RE = ubRegExp(`${UB_START}kl\\.?\\s*`, "gi");
const KL_TIME_SPAN_RE = ubRegExp(`${UB_START}kl\\.?\\s*\\d{1,2}[:.]\\d{2}(?:\\s*[-–—]\\s*\\d{1,2}[:.]\\d{2})?`, "gi");
function normalizeTimeToken(raw) {
    if (!raw)
        return null;
    const norm = raw
        .toLowerCase()
        .replace(KL_PREFIX_RE, "")
        .replace(/\./g, ":")
        .replace(/\s+/g, "");
    return norm || null;
}
function timesConflict(rTime, pTime) {
    if (rTime === pTime)
        return false;
    if (!rTime.includes("-") || !pTime.includes("-")) {
        return (rTime.split(/[-–]/)[0] ?? "") !== (pTime.split(/[-–]/)[0] ?? "");
    }
    return true;
}
function extractPlaceStems(timePlace) {
    const timeExpr = findTimeExpression(timePlace);
    let stripped = timeExpr ? timePlace.replace(timeExpr, " ") : timePlace;
    stripped = stripped.replace(KL_TIME_SPAN_RE, " ").replace(/[,·|–—-]+/g, " ");
    const out = new Set();
    for (const tok of stripped.split(/\s+/)) {
        const clean = tok.toLowerCase().replace(/[^a-zæøå0-9]/g, "");
        if (clean.length < 3 || clean === "ved" || clean === "til")
            continue;
        const stem = stemDanishWord(clean);
        if (stem.length >= 3)
            out.add(stem);
    }
    return out;
}
function extractPackingStems(text) {
    const out = new Set();
    for (const m of text.matchAll(PACKING_NOUN_RE)) {
        const stem = stemDanishWord(m[0] ?? "");
        if (stem.length >= 2)
            out.add(stem);
    }
    for (const m of text.matchAll(EXPLICIT_BRING_CLAUSE_RE)) {
        const clause = m[1] ?? m[2] ?? "";
        for (const rawTok of clause.split(/[\s,;/&+()-]+/)) {
            const clean = rawTok.toLowerCase().replace(/[^a-zæøå0-9]/g, "");
            if (clean.length < 4 || BRING_STOPWORDS.has(clean))
                continue;
            const stem = stemDanishWord(clean);
            if (stem.length >= 3 && !BRING_STOPWORDS.has(stem))
                out.add(stem);
        }
    }
    return out;
}
function canonicalDomainToken(raw) {
    const low = raw.toLowerCase().replace(/[-\s]+/g, "");
    if (low === "foedselsdag")
        return "fødselsdag";
    if (low === "feriepasning")
        return "ferieregistrering";
    return low;
}
/** Extracts normalized Danish school-event domain tokens for topic alignment/guardrails. */
export function extractDomainSet(text) {
    const out = new Set();
    for (const m of text.matchAll(EVENT_DOMAIN_RE)) {
        const tok = canonicalDomainToken(m[0] ?? "");
        if (tok)
            out.add(tok);
    }
    return out;
}
/** True when two string sets share at least one element. */
export function setsOverlap(a, b) {
    for (const item of a) {
        if (b.has(item))
            return true;
    }
    return false;
}
function stemsOverlapPrefix(stem, primaryStems, minLen, prefixOnly) {
    if (primaryStems.has(stem))
        return true;
    if (stem.length < minLen)
        return false;
    for (const pStem of primaryStems) {
        if (pStem.length < minLen)
            continue;
        if (prefixOnly) {
            if (pStem.startsWith(stem) || stem.startsWith(pStem))
                return true;
        }
        else if (pStem.includes(stem) || stem.includes(pStem)) {
            return true;
        }
    }
    return false;
}
/** True when two actions anchor on disjoint named domains (e.g. skole-hjem vs julehygge). */
export function hasConflictingDomain(primary, reminder) {
    const dA = extractDomainSet(`${primary.title} ${primary.quote}`);
    const dB = extractDomainSet(`${reminder.title} ${reminder.quote}`);
    return dA.size > 0 && dB.size > 0 && !setsOverlap(dA, dB);
}
/** True for `aendring` cards carrying explicit cancellation, closure, or reschedule cues. */
export function isDisruptiveChangeAction(action) {
    return (action.type === "aendring" &&
        CHANGE_OR_CANCEL_RE.test(`${action.title} ${action.quote}`));
}
/** True when an extracted item reads as an RSVP/follow-up nudge rather than a new change/trip. */
export function isFollowupReminderAction(action) {
    if (action.type === "aendring" ||
        action.type === "foedselsdag" ||
        action.type === "tur" ||
        action.source === "timetable" ||
        action.source === "calendar") {
        return false;
    }
    return ((action.type === "svarfrist" || action.type === "husk") &&
        FOLLOWUP_REMINDER_RE.test(`${action.title} ${action.quote}`));
}
/** Compares a follow-up reminder against a primary event card to detect any new details. */
export function analyzeFollowupDelta(reminder, primary) {
    if (reminder.type === "aendring" ||
        CHANGE_OR_CANCEL_RE.test(`${reminder.title} ${reminder.quote}`)) {
        return { hasSubstantiveNewInfo: true, reason: "change" };
    }
    if (reminder.timePlace && primary.timePlace) {
        const rTime = normalizeTimeToken(findTimeExpression(reminder.timePlace));
        const pTime = normalizeTimeToken(findTimeExpression(primary.timePlace));
        if (rTime && pTime && timesConflict(rTime, pTime)) {
            return { hasSubstantiveNewInfo: true, reason: "time_place_conflict" };
        }
        const rPlace = extractPlaceStems(reminder.timePlace);
        const pPlace = extractPlaceStems(primary.timePlace);
        if (rPlace.size > 0 &&
            pPlace.size > 0 &&
            !setsOverlap(rPlace, pPlace) &&
            ![...rPlace].some((s) => stemsOverlapPrefix(s, pPlace, 5, false))) {
            return { hasSubstantiveNewInfo: true, reason: "time_place_conflict" };
        }
    }
    const remPack = extractPackingStems(`${reminder.title} ${reminder.quote}`);
    if (remPack.size > 0) {
        const priText = `${primary.title} ${primary.quote}`;
        const priStems = new Set([
            ...extractStemsFromText(priText),
            ...extractPackingStems(priText),
        ]);
        for (const s of remPack) {
            if (!stemsOverlapPrefix(s, priStems, 4, true)) {
                return { hasSubstantiveNewInfo: true, reason: "new_packing" };
            }
        }
    }
    if ((reminder.mobilePayBox !== null &&
        reminder.mobilePayBox !== primary.mobilePayBox) ||
        (reminder.amountDkk !== null && reminder.amountDkk !== primary.amountDkk)) {
        return { hasSubstantiveNewInfo: true, reason: "new_payment" };
    }
    if (primary.deadline !== null &&
        reminder.deadline !== null &&
        reminder.deadline < primary.deadline) {
        return { hasSubstantiveNewInfo: true, reason: "tighter_deadline" };
    }
    return { hasSubstantiveNewInfo: false, reason: null };
}
