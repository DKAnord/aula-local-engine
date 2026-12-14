import { datedCoversUndatedChild } from "./dedupe-helpers.js";
const PASSIVE_BDAY_QUOTE_RE = /^(.+?)\s+fra\s+.+?\s+(?:klasse|stue)\s+har\s+fødselsdag(?=$|[^\p{L}\d])/iu;
const PASSIVE_BDAY_TITLE_RE = /^(?:klasse)?kammerat\s+(.+?)(?:\s*\(\d+\s*år\))?\s+har\s+fødselsdag$/i;
const NON_SURNAME_WORDS = " af bliver børnefødselsdag børnehave d dag de december deler den denne der det du efter eller en er et februar fejrer fest foedselsdag for fra fredag fylder fødselsdag før gave gaver gerne giver glæder han hans har hendes her hjemme holder hos hun håber i idag igen imorgen indbydelse invitation inviterer inviteres januar jeg kan kl klasse klassefest klassefødselsdag klokken kommer lørdag man mandag marts med medbringer men min mine mit må måske november næste og oktober om onsdag plus på samt selv senest september sfo sin sine sit skal skole skolen som stue stuen s.u svarfrist søndag tager til tilmelding tirsdag torsdag uden under var ved vi vil vores vuggestue år aar ønsker ";
const UB_L = "(?:^|[^\\p{L}\\d])";
const escReg = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function hasNameToken(text, token) {
    if (!text || token.length < 2)
        return false;
    return new RegExp(`${UB_L}${escReg(token)}(?:['’]?s)?(?=$|[^\\p{L}\\d-])`, "u").test(text);
}
function hasConflictingSurname(text, tokens) {
    const [first, ...raw] = tokens;
    const rest = raw.map((t) => t.replace(/\.+$/, "")).filter(Boolean);
    if (!text || !first || !rest.length)
        return false;
    const pat = `${UB_L}${escReg(first)}(?:['’]?s)?(?=$|[^\\p{L}\\d])(-[\\p{L}]+|(?:[ \\t]+[\\p{L}][\\p{L}'’.-]*){1,3})`;
    for (const m of text.matchAll(new RegExp(pat, "gu"))) {
        if (m[1]?.startsWith("-"))
            return true;
        for (const w of (m[1] ?? "").trim().split(/[ \t]+/)) {
            const t = w.replace(/(?:['’]s?|[.-]+)$/u, "");
            if (!t || w === "i" || NON_SURNAME_WORDS.includes(` ${t} `))
                break;
            const ok = rest.some((r) => t === r ||
                t === `${r}s` ||
                (Math.min(t.length, r.length) === 1 && r[0] === t[0]));
            if (!ok)
                return true;
            if (w.endsWith(".") && t.length >= 2)
                break;
        }
    }
    return false;
}
/** Extracts the classmate name from a passive Aula calendar birthday action. */
export function extractPassiveCalendarBirthdayName(action) {
    if (action.source !== "calendar" || action.type !== "foedselsdag") {
        return null;
    }
    const qMatch = PASSIVE_BDAY_QUOTE_RE.exec(action.quote.trim());
    if (qMatch?.[1]?.trim())
        return qMatch[1].trim();
    const tMatch = PASSIVE_BDAY_TITLE_RE.exec(action.title.trim());
    return tMatch?.[1]?.trim() || null;
}
function sameClassmateName(nameA, nameB) {
    const aLow = nameA.trim().toLowerCase();
    const bLow = nameB.trim().toLowerCase();
    if (!aLow || !bLow)
        return false;
    if (aLow === bLow)
        return true;
    const aToks = aLow.split(/\s+/).filter(Boolean);
    const bToks = bLow.split(/\s+/).filter(Boolean);
    if (!aToks[0] || aToks[0] !== bToks[0])
        return false;
    return (!hasConflictingSurname(bLow, aToks) && !hasConflictingSurname(aLow, bToks));
}
function inviteMatchesClassmateName(invite, classmateName) {
    const fullLow = classmateName.trim().toLowerCase();
    const tokens = fullLow.split(/\s+/).filter(Boolean);
    const first = tokens[0] ?? "";
    if (first.length < 2)
        return false;
    const combined = `${invite.title}\n${invite.quote}`.toLowerCase();
    if (tokens.length > 1) {
        const fullRe = new RegExp(`${UB_L}${tokens.map(escReg).join("\\s+")}(?:['’]?s)?(?=$|[^\\p{L}\\d-])`, "u");
        if (fullRe.test(combined))
            return true;
    }
    return (hasNameToken(combined, first) && !hasConflictingSurname(combined, tokens));
}
/**
 * Classifies a same-day pair of `foedselsdag` actions when at least one is a
 * passive Aula calendar classmate birthday:
 * - `"match"`: same classmate (including unattributed photo/manual invite -> inherits child)
 * - `"distinct"`: different classmates or different children (never merge on generic `fødselsdag` stem)
 * - `"fallback"`: neither is a passive calendar classmate birthday (defer to standard dedupe)
 */
export function classifySameDayBirthdayPair(a, b) {
    if (a.type !== "foedselsdag" || b.type !== "foedselsdag")
        return "fallback";
    const nameA = extractPassiveCalendarBirthdayName(a);
    const nameB = extractPassiveCalendarBirthdayName(b);
    if (!nameA && !nameB)
        return "fallback";
    if (nameA && nameB) {
        if ((a.child ?? "") !== (b.child ?? ""))
            return "distinct";
        return sameClassmateName(nameA, nameB) ? "match" : "distinct";
    }
    const [calBday, calName, invite] = nameA
        ? [a, nameA, b]
        : [b, nameB ?? "", a];
    if (!datedCoversUndatedChild(calBday.child, invite.child))
        return "distinct";
    return inviteMatchesClassmateName(invite, calName) ? "match" : "distinct";
}
