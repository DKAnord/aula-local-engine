import { HARD_DEADLINE_RE } from "./action-cues.js";
import { HARD_FUTURE_ACTION_RE } from "./calendar-noise.js";
import { extractExplicitDates, parseIsoParts } from "./danish-date.js";
import { CONCRETE_PREP_OR_LOGISTICS_GUARD_RE } from "./noise-recap-guards.js";
import { findTimeExpression } from "./ocr-clean.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
const DANISH_STOPWORDS = new Set([
    "og",
    "i",
    "til",
    "på",
    "af",
    "for",
    "med",
    "der",
    "er",
    "at",
    "en",
    "et",
    "den",
    "det",
    "de",
    "som",
    "vi",
    "kan",
    "skal",
    "må",
    "hvis",
    "man",
    "har",
    "ved",
    "fra",
    "om",
    "eller",
    "så",
    "bliver",
    "efter",
    "inden",
    "senest",
    "du",
    "dig",
    "jer",
    "vores",
    "deres",
    "alle",
    "lidt",
    "meget",
    "gerne",
    "evt",
    "pga",
    "fx",
    "husk",
]);
const GENERIC_LONG_STEMS = new Set([
    "medbring",
    "medbragt",
    "medbringe",
    "forældre",
    "forældr",
    "eleverne",
    "elevern",
    "elever",
    "børnene",
    "børnen",
    "velkommen",
    "bedsteforældr",
    "bedsteforældren",
    "bedsteforældre",
    "mandag",
    "tirsdag",
    "onsdag",
    "torsdag",
    "fredag",
    "lørdag",
    "søndag",
]);
const AENDRING_CORE_STEMS = new Set([
    "lukk",
    "lukket",
    "aflyst",
    "aflys",
    "salatbar",
    "idræt",
    "svømning",
    "svøm",
]);
export function stemDanishWord(word) {
    let w = word.toLowerCase().replace(/[^a-zæøå0-9]/g, "");
    if (w.length > 6) {
        w = w.replace(/(?:ningen|ninger|ning|elser|else|erne|ene)$/, "");
    }
    if (w.length > 4) {
        w = w.replace(/(?:er|en|et|e|s)$/, "");
    }
    return w;
}
export function extractStemsFromText(raw) {
    const out = new Set();
    for (const token of raw.split(/\s+/)) {
        const clean = token.toLowerCase().replace(/[^a-zæøå0-9]/g, "");
        if (clean.length < 2 || DANISH_STOPWORDS.has(clean))
            continue;
        const stem = stemDanishWord(clean);
        if (stem.length >= 2)
            out.add(stem);
    }
    return out;
}
function stemsMatch(stemsA, stemsB, bothAendring) {
    if (stemsA.size === 0 || stemsB.size === 0)
        return false;
    let shared = 0;
    let hasLongStem = false;
    let hasAendringCore = false;
    for (const sA of stemsA) {
        let matched = stemsB.has(sA);
        let longMatch = matched && sA.length >= 8 && !GENERIC_LONG_STEMS.has(sA);
        if (!matched && !GENERIC_LONG_STEMS.has(sA)) {
            for (const sB of stemsB) {
                if (GENERIC_LONG_STEMS.has(sB))
                    continue;
                if (sA.length >= 8 &&
                    sB.length >= 8 &&
                    (sA.startsWith(sB) || sB.startsWith(sA))) {
                    matched = true;
                    longMatch = true;
                    break;
                }
                if ((sA.length >= 8 && sB.length >= 6 && sA.includes(sB)) ||
                    (sB.length >= 8 && sA.length >= 6 && sB.includes(sA))) {
                    matched = true;
                    break;
                }
            }
        }
        if (!matched)
            continue;
        shared += 1;
        if (longMatch)
            hasLongStem = true;
        if (AENDRING_CORE_STEMS.has(sA))
            hasAendringCore = true;
    }
    if (hasLongStem)
        return true;
    if (bothAendring && hasAendringCore)
        return true;
    const union = stemsA.size + stemsB.size - shared;
    const minSize = Math.min(stemsA.size, stemsB.size);
    if (minSize === 1)
        return shared === 1;
    return (shared >= 2 &&
        ((union > 0 && shared / union >= 0.5) ||
            (minSize > 0 && shared / minSize >= 0.66)));
}
export function actionsMatchTopic(a, b) {
    const bothAendring = a.type === "aendring" && b.type === "aendring";
    const fullA = extractStemsFromText(`${a.title} ${a.quote}`);
    const fullB = extractStemsFromText(`${b.title} ${b.quote}`);
    if (stemsMatch(fullA, fullB, bothAendring))
        return true;
    const titleA = extractStemsFromText(a.title);
    const titleB = extractStemsFromText(b.title);
    return (titleA.size >= 2 &&
        titleB.size >= 2 &&
        stemsMatch(titleA, titleB, bothAendring));
}
export function isUndatedAction(action) {
    return action.date === null && action.deadline === null;
}
const CHILD_SPLIT_RE = ubRegExp(String.raw `\s*(?:&|,|\/|${UB_START}og${UB_END})\s*`, "i");
const MENU_DOC_NAME_RE = wordWrap("menuplan|ugemenu|madplan");
const MONDAY_WORD_RE = wordWrap("mandag");
const TUESDAY_WORD_RE = wordWrap("tirsdag");
const WEEKEND_WORD_RE = wordWrap("lørdag|lordag|søndag|sondag|weekend\\w*");
export function splitChildTokens(val) {
    return (val ?? "")
        .split(CHILD_SPLIT_RE)
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
}
export function datedCoversUndatedChild(datedChild, undatedChild) {
    const dToks = splitChildTokens(datedChild);
    const uToks = splitChildTokens(undatedChild);
    if (dToks.length === 0 || uToks.length === 0)
        return true;
    return uToks.every((tok) => dToks.includes(tok));
}
export function isNoisyOcrDumpQuote(quote) {
    const trimmed = quote.trim();
    if (trimmed.length <= 160)
        return false;
    const letters = trimmed.match(/[A-Za-zÆØÅæøå]/g) ?? [];
    if (letters.length === 0)
        return false;
    const upperCount = letters.filter((ch) => /[A-ZÆØÅ]/.test(ch)).length;
    if (upperCount / letters.length >= 0.45)
        return true;
    return (MENU_DOC_NAME_RE.test(trimmed) &&
        MONDAY_WORD_RE.test(trimmed) &&
        TUESDAY_WORD_RE.test(trimmed));
}
export function pickPreferredQuote(winnerQuote, loserQuote) {
    if (isNoisyOcrDumpQuote(winnerQuote)) {
        const cleanLoser = loserQuote.trim();
        if (cleanLoser.length >= 12 &&
            cleanLoser.length <= 140 &&
            !isNoisyOcrDumpQuote(cleanLoser)) {
            return loserQuote;
        }
    }
    return winnerQuote;
}
function hasTimeAndPlace(timePlace) {
    if (!timePlace)
        return false;
    const time = findTimeExpression(timePlace);
    if (!time)
        return false;
    const rest = timePlace.replace(time, "").replace(/[\s,·|–-]+/g, "");
    return rest.length >= 3;
}
export function richnessScore(a) {
    let score = isNoisyOcrDumpQuote(a.quote)
        ? -60
        : Math.min(a.quote.length, 140);
    if (a.deadline)
        score += 200;
    if (a.timePlace)
        score += hasTimeAndPlace(a.timePlace) ? 130 : 80;
    if (a.rsvpPhone)
        score += 100;
    if (a.mobilePayBox)
        score += 100;
    if (a.amountDkk !== null)
        score += 60;
    if (a.url)
        score += 60;
    if (a.type === "tur" ||
        a.type === "aendring" ||
        a.type === "foedselsdag" ||
        a.type === "betaling") {
        score += 50;
    }
    if (a.title.endsWith("…"))
        score -= 8;
    else if (a.title.length >= 20)
        score += 10;
    return score;
}
const GENERIC_INVITE_PROSE_RE = wordWrap([
    "inviter\\w*",
    "invitation\\w*",
    "velkommen\\s+til",
]);
const INVITE_EVENT_STOP_STEMS = new Set("forældre forældr eleverne elevern elever børnene børnen børn velkommen inviter invitere inviterer inviteres inviteret invitation medbring medbragt medbringe gerne gern forbi hyggelig hyggelige hyggeligt dejlig dejlige formiddag eftermiddag aften morgen skolen skole klassen klass stuen børnehav børnehaven vuggestu vuggestuen mandag tirsdag onsdag torsdag fredag lørdag søndag besked besøg kommer komme jeres vores deres sætter muligt forbered forberede".split(" "));
const GENERIC_INVITE_INSTITUTION_PLACE_RE = /^(?:(?:i|på)\s+(?:børnehaven|vuggestuen|klassen|skolen|stuen|sfo'?en|aulaen|hallen|fællesrummet|skolegården|biblioteket|kantinen)|[a-zæøå]+stuen)$/i;
/** True for undated generic invitation prose lacking concrete logistics, RSVP, payment, or bring cues. */
export function isGenericUndatedInviteAction(action) {
    if (!isUndatedAction(action))
        return false;
    if (action.type === "svarfrist" ||
        action.type === "betaling" ||
        action.type === "aendring" ||
        action.type === "foedselsdag") {
        return false;
    }
    const hasConcreteTimePlace = action.timePlace !== null &&
        (findTimeExpression(action.timePlace) !== null ||
            !GENERIC_INVITE_INSTITUTION_PLACE_RE.test(action.timePlace.trim()));
    if (hasConcreteTimePlace ||
        action.rsvpPhone !== null ||
        action.mobilePayBox !== null ||
        action.amountDkk !== null ||
        action.url !== null) {
        return false;
    }
    const text = `${action.title} ${action.quote}`;
    return (GENERIC_INVITE_PROSE_RE.test(text) &&
        !HARD_FUTURE_ACTION_RE.test(text) &&
        !HARD_DEADLINE_RE.test(text) &&
        !CONCRETE_PREP_OR_LOGISTICS_GUARD_RE.test(text));
}
/** True when `candidate` is a richer dated, RSVP, payment, or logistics-bearing action than a generic invite. */
export function isRicherThanGenericInvite(candidate) {
    if (isGenericUndatedInviteAction(candidate))
        return false;
    return (!isUndatedAction(candidate) ||
        candidate.type === "svarfrist" ||
        candidate.type === "betaling" ||
        candidate.type === "foedselsdag" ||
        candidate.type === "aendring" ||
        candidate.timePlace !== null ||
        candidate.rsvpPhone !== null ||
        candidate.mobilePayBox !== null ||
        candidate.amountDkk !== null ||
        candidate.url !== null);
}
/** True when generic invitation prose refers to the same event as a richer actionable/RSVP card. */
export function inviteMatchesRicherEvent(invite, richer) {
    if (actionsMatchTopic(invite, richer))
        return true;
    const filterEventStems = (a) => [...extractStemsFromText(`${a.title} ${a.quote}`)].filter((s) => s.length >= 6 && !INVITE_EVENT_STOP_STEMS.has(s));
    const inviteStems = filterEventStems(invite);
    const richerStems = filterEventStems(richer);
    for (const sA of inviteStems) {
        for (const sB of richerStems) {
            if (sA === sB)
                return true;
            if (sA.length >= 7 &&
                sB.length >= 7 &&
                (sA.startsWith(sB) || sB.startsWith(sA))) {
                return true;
            }
        }
    }
    return false;
}
export function isUnanchoredWeekend(action) {
    const iso = action.date ?? action.deadline;
    if (!iso)
        return false;
    const p = parseIsoParts(iso);
    if (!p)
        return false;
    const dow = new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay();
    if (dow !== 0 && dow !== 6)
        return false;
    const text = `${action.title} ${action.quote}`;
    if (WEEKEND_WORD_RE.test(text)) {
        return false;
    }
    return !extractExplicitDates(text, iso).includes(iso);
}
