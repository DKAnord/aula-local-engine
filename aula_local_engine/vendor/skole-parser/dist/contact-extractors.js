import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
const PHONE_CANDIDATE_RE = ubRegExp(String.raw `(?:\+45\s*)?(\d{2}[\s-]?\d{2}[\s-]?\d{2}[\s-]?\d{2})${UB_END}`, "g");
const RSVP_PHONE_CUE_RE = wordWrap("sms|tlf\\.?|telefon(?:nummer|nr\\.?)?|mobil(?:nummer|nr\\.?)?|ring(?:e)?|skriv(?:\\s+[\\p{L}\\d]+){0,2}\\s+(?:til|på)|svar(?:\\s+udbedes|\\s+(?:til|på))|s\\.?\\s*u\\.?|tilmelding|giv(?:e)?\\s+(?:[\\p{L}\\d]+\\s+){0,2}besked|meld(?:e)?\\s+(?:[\\p{L}\\d]+\\s+){0,2}(?:tilbage|afbud|ind)");
const SUFFIX_PHONE_CUE_RE = wordWrap("sms|tlf\\.?|telefon|mobil|ring");
const NON_PHONE_ID_BEFORE_RE = ubRegExp(String.raw `${UB_START}(?:ordrenr|ordre|ordrenummer|faktura|fakturanr|ean|cvr|ref|referencenr|reference|konto|kontonr|reg|regnr|billetnr|kundenr|medlemsnr|id)\.?[\s:#-]*$`, "i");
const BOX_LINK_RE = String.raw `(?:[:#-]|(?:(?:er|bliver|blevet|hedder)(?:\s+(?:nu|her))?(?:\s+(?:ændret|rettet|opdateret|flyttet)\s+til)?|(?:ændret|rettet|opdateret|flyttet)\s+til)(?=\s))`;
const MOBILEPAY_BOX_RE = ubRegExp(String.raw `${UB_START}mobilepay(?:\s*(?:box|boks|nr\.?))?(?:\s*${BOX_LINK_RE})?\s*([0-9a-z]{4,8})(?!\s*(?:,-|kr\.?|dkk))${UB_END}`, "gi");
const STANDALONE_BOX_RE = ubRegExp(String.raw `${UB_START}(?:box|boks)\s*(?:${BOX_LINK_RE}\s*([0-9]{4}[a-z]{1,3}|[0-9]{5,6})|\s+([0-9]{4}[a-z]{1,3}))(?!\s*(?:,-|kr\.?|dkk))${UB_END}`, "gi");
/** Extracts an 8-digit Danish phone number only when an SMS/phone/RSVP cue appears nearby. */
export function extractDanishPhone(text) {
    for (const m of text.matchAll(PHONE_CANDIDATE_RE)) {
        if (!m[1])
            continue;
        const idx = m.index ?? 0;
        const charBefore = idx > 0 ? (text[idx - 1] ?? "") : "";
        if (charBefore === "/" || charBefore === "-" || /\d/.test(charBefore))
            continue;
        const digits = m[1].replace(/\D/g, "");
        if (digits.length !== 8)
            continue;
        if (/^202\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/.test(digits))
            continue;
        const rawBefore = text.slice(Math.max(0, idx - 64), idx);
        const masked = rawBefore.replace(ubRegExp(String.raw `${UB_START}(s\.?u|tlf|d|kl|nr)\.`, "gi"), "$1\uE000");
        const lastPara = masked.split(/\n\s*\n/).pop() ?? masked;
        const localBefore = (lastPara.split(/[.!?](?:\s+|$)/).pop() ?? lastPara).replaceAll("\uE000", ".");
        if (NON_PHONE_ID_BEFORE_RE.test(localBefore))
            continue;
        const matchEnd = idx + m[0].length;
        const localAfter = text.slice(matchEnd, matchEnd + 24).split(/\r?\n/)[0] ?? "";
        if (RSVP_PHONE_CUE_RE.test(localBefore) ||
            SUFFIX_PHONE_CUE_RE.test(localAfter))
            return digits;
    }
    return null;
}
/** Verifies an 8-digit RSVP phone number and phone/SMS/RSVP cue both appear in `sourceText`. */
export function isGroundedRsvpPhoneInSource(phone, sourceText) {
    if (!RSVP_PHONE_CUE_RE.test(sourceText))
        return false;
    const raw = phone.replace(/\D/g, "");
    const digits = raw.length === 10 && raw.startsWith("45") ? raw.slice(2) : raw;
    if (digits.length !== 8)
        return false;
    const re = new RegExp(`(?<!\\d)(?:\\+45[\\s-]?)?${digits.split("").join("[\\s-]?")}(?!\\d)`, "g");
    for (const m of sourceText.matchAll(re)) {
        const before = sourceText.slice(Math.max(0, (m.index ?? 0) - 24), m.index ?? 0);
        if (!NON_PHONE_ID_BEFORE_RE.test(before))
            return true;
    }
    return false;
}
/** Verifies DKK amount digits (plain, Danish thousand-grouped `1.250`, or decimal) appear in `sourceText`. */
export function isGroundedAmountInSource(amount, sourceText) {
    const intVal = Math.trunc(amount);
    if (intVal <= 0)
        return false;
    const plain = String(intVal);
    const sep = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, "\\.");
    const vars = [plain, ...(intVal >= 1000 ? [sep(plain)] : [])];
    if (!Number.isInteger(amount)) {
        const [ip, fp] = String(amount).split(".");
        if (ip && fp)
            vars.push(`${ip}[.,]${fp}`, ...(intVal >= 1000 ? [`${sep(ip)}[.,]${fp}`] : []));
    }
    return new RegExp(`(?<![\\d./])(?:${vars.join("|")})(?:,\\d{1,2}|(?:\\.00(?=\\s*(?:,-|kr|dkk))))?(?![\\d/]|(?:\\.\\d))`, "iu").test(sourceText);
}
/** Verifies a MobilePay box code or its digit sequence appears in `sourceText`. */
export function isGroundedMobilePayInSource(box, sourceText) {
    const alnum = box.replace(/[^a-z0-9]/gi, "");
    if (!alnum)
        return false;
    if (ubRegExp(`${UB_START}${alnum.split("").join("\\s*")}${UB_END}`, "i").test(sourceText))
        return true;
    const digits = alnum.replace(/\D/g, "");
    if (digits.length < 4 ||
        (digits !== alnum && !wordWrap("mobilepay|boks|box").test(sourceText))) {
        return false;
    }
    return new RegExp(`(?<!\\d)${digits.split("").join("[\\s-]?")}(?!\\d)`).test(sourceText);
}
/** Extracts a 4-8 character alphanumeric MobilePay box number containing at least one digit, preferring later/corrected codes. */
export function extractMobilePayBox(text) {
    let best = null;
    for (const m of text.matchAll(MOBILEPAY_BOX_RE)) {
        if (m[1] && /\d/.test(m[1])) {
            best = { index: m.index ?? 0, code: m[1].toUpperCase() };
        }
    }
    for (const boxMatch of text.matchAll(STANDALONE_BOX_RE)) {
        const boxCode = boxMatch[1] ?? boxMatch[2];
        const idx = boxMatch.index ?? 0;
        if (boxCode && /\d/.test(boxCode) && (!best || idx > best.index)) {
            best = { index: idx, code: boxCode.toUpperCase() };
        }
    }
    return best?.code ?? null;
}
