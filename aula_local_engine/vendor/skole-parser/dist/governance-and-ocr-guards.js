import { ACTION_CUE_RE, HARD_DEADLINE_RE, hasAssignmentHandinCue, MENU_DOC_RE, PARENT_SIGNUP_CUE_SOURCE, } from "./action-cues.js";
import { IN_SCHOOL_VISITOR_RE } from "./calendar-noise.js";
import { extractDanishPhone, extractMobilePayBox, } from "./contact-extractors.js";
import { AULA_POST_META_LINE_RE, extractExplicitDates } from "./danish-date.js";
import { hasExplicitConsentRequest } from "./hard-eval-guards.js";
import { isPastRecapNoise, stripGiftBudgetCaps } from "./noise-recap-guards.js";
import { findTimeExpression, normalizeOcrText } from "./ocr-clean.js";
import { isBioExcursionText } from "./skema-rules.js";
import { SPECIAL_BRING_DAY_RE } from "./standing-rule-guard.js";
import { isHardAnchoredThemeDayOrPrep } from "./themeday-and-prep-rules.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
const EXPLICIT_PARENT_ACTION_OVERRIDE_RE = wordWrap([
    "mobilepay",
    "klassekasse\\w*",
    "indbetal\\w*",
    "egenbetaling\\w*",
    "husk\\s+at\\s+(?:medbring\\w*|pakk\\w*|tilmeld\\w*)",
    "tilmeld\\w*\\s+(?:jeres\\s+barn|senest)",
]);
const INSTITUTIONAL_LARGE_DKK_RE = ubRegExp(String.raw `${UB_START}\d{2,3}\.\d{3}(?:\.\d{3})?(?:\s*[-–]\s*\d{2,3}\.\d{3}(?:\.\d{3})?)?\s*(?:,-|kr\.?|dkk)${UB_END}`, "i");
const INSTITUTIONAL_BUDGET_RE = wordWrap([
    "regnskabsår\\w*",
    "årsregnskab\\w*",
    "driftsbudget\\w*",
    "driftsregnskab\\w*",
    "status\\s+på\\s+økonomi\\w*",
    "økonomi\\s+20\\d{2}",
    "kommunens?\\s+tilskud",
    "(?:stort\\s+)?(?:underskud|overskud)\\s+(?:på|i|til)",
    "budget(?:forlig|ramme|oversigt|status|tal|opfølgning)?",
]);
const INSTITUTIONAL_GOVERNANCE_RE = ubRegExp([
    wordWrap([
        "forældre(?:bestyrelses|råds)(?:møde|valg)\\w*",
        "pædagogisk\\s+tilsyn",
        "tilsynsrapport\\w*",
        "brugerundersøgelse\\w*",
        "forældretilfredshedsundersøgelse\\w*",
        "årshjul\\s+for\\s+forældre(?:råd|bestyrelse)\\w*",
        "referat(?:er)?\\s+(?:af|fra)\\s+(?:forældre)?(?:bestyrelses|råds)?møde\\w*",
        "referater\\s+(?:af|fra)\\s+[^.\\n]{0,40}afholdt\\w*",
    ]).source,
    String.raw `${UB_START}dagsorden\s+\d+\.`,
    String.raw `${UB_START}rapport(?:en)?\s+(?:skal\s+indsendes|er\s+i\s+skrivende\s+stund|fra\s+tilsyn\w*)${UB_END}`,
].join("|"), "i");
const CANTEEN_OVERRIDE_RE = wordWrap([
    "mobilepay",
    "klassekasse\\w*",
    "indbetal\\w*",
    "betal\\w*\\s+senest",
    "bestil\\w*(?:\\s+[\\p{L}\\d]+){0,3}\\s+(?:senest|inden)",
    "opret\\s+betalingskort",
]);
const DKK_AMOUNT_TOKEN_RE = ubRegExp(String.raw `(?<![\p{L}\d]|\d\.)\d{1,4}(?:[,.]\d{2})?\s*(?:,-|kr\.?|dkk)${UB_END}`, "i");
const PAREN_DISH_PRICE_RE = /\(\s*\d{1,3}(?:[,.]\d{2})?\s*(?:,-|kr\.?|dkk)\s*\)/i;
const PRIS_PR_PORTION_RE = wordWrap("pris\\s+pr\\.?\\s*(?:portion|ret|stk|dag|måltid|barn)");
const CANTEEN_FRAMING_RE = wordWrap([
    "kantine\\w*",
    "skolebod\\w*",
    "bod(?:en)?",
    "madordning\\w*",
    "ugens\\s+menu",
    "madplan",
    "frokostplan",
    "dagens\\s+ret",
    "standard\\s+ret",
    "frokostmenu",
    "skolemad",
]);
const PAYMENT_VERB_RE = wordWrap(["betal\\w*", "indbetal\\w*"]);
const VOLUNTEER_OFFER_RE = ubRegExp(String.raw `(?:^|[\s.,!?:;(])${UB_START}hvis\s+(?:i|du|nogen|der\s+er\s+nogen)${UB_END}[^.!?\n]{0,75}${UB_START}(?:har\s+lyst\s+til\s+at\s+hjælpe|kan\s+hjælpe|vil\s+hjælpe|har\s+tid\s+til\s+at\s+hjælpe|har\s+overskud\s+til\s+at\s+hjælpe)${UB_END}`, "i");
const ANY_PAY_CUE_RE = ubRegExp(String.raw `${UB_START}(?:mobilepay|klassekasse\w*|indbetal\w*)${UB_END}|(?<![\p{L}\d]|\d\.)\d{1,5}(?:[,.]\d{2})?\s*(?:,-|kr\.?|dkk)${UB_END}`, "i");
const BARE_HEADER_TERM_RE = wordWrap("ugemenu|uge-?menu|madplan|mad-?plan|menuplan|ugens\\s+(?:menu|mad(?:plan)?|plan|brev|info)|frokostmenu|frokostplan|skolemad|madordning\\w*|kantine(?:ns?)?(?:\\s+menu)?|skolebod(?:en)?(?:\\s+menu)?|salatbar(?:en)?|diner|menu|ugeplan|ugebrev|skoleskema|tidsskema|skema|månedsplan|årsplan|aktivitetsplan|nyhedsbrev|generelt\\s+om\\s+ugen|til\\s+kalenderen|klassens\\s+kalender|vigtige\\s+datoer|dagens\\s+ret|ugens\\s+ret");
const BARE_HEADER_QUALIFIER_RE = wordWrap("(?:for|i|til|fra|af|med|og|den|det|på|om|se|her|er|ny|opdateret|vedhæftet|vedhæftede)|(?:for\\s+)?uge\\s*\\d{1,2}|\\d{1,2}\\.?\\s*[a-zæøå]|\\d{1,2}\\.\\s*klasse|20\\d{2}|(?:januar|februar|marts|april|maj|juni|juli|august|september|oktober|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|okt|nov|dec)|[a-zæøå]*(?:skole\\w*|børnehave\\w*|sfo\\w*|fritids\\w*|klub\\w*)", "gi");
const HEADER_LEAD_VERB_RE = /^(?:husk(?:\s+at)?|se|tjek|læs|info\s+om|orientering\s+om)\s+/i;
export const KL_OR_PHONE_OR_URL_RE = ubRegExp(String.raw `${UB_START}kl\.?\s*\d|${UB_START}\d{8}${UB_END}|https?:\/\/|\.[a-z]{2,}\/`, "i");
export const ATTACHMENT_CHIP_LINE_RE = /^\s*\S+\.(?:pdf|jpe?g|png|docx?|xlsx?)\s*\(\s*\d+(?:[.,]\d+)?\s*[kmg]?b\s*\)\s*$/i;
/** Returns true for bare document/menu/schedule header lines without actionable detail. */
export function isBarePhotoHeaderLine(line) {
    const cleaned = line
        .replace(/^[-*•]+\s*/, "")
        .replace(/\s+/g, " ")
        .trim();
    if (!cleaned || cleaned.length > 80)
        return false;
    if (ATTACHMENT_CHIP_LINE_RE.test(cleaned) ||
        AULA_POST_META_LINE_RE.test(cleaned)) {
        return true;
    }
    if (/^(?:mødested|sted|adresse|lokation|dato|tid|tidspunkt|klokken)\s*:\s*\S/i.test(cleaned)) {
        return false;
    }
    if (ACTION_CUE_RE.test(cleaned) ||
        HARD_DEADLINE_RE.test(cleaned) ||
        KL_OR_PHONE_OR_URL_RE.test(cleaned)) {
        return false;
    }
    if (/^uge\s*\d{1,2}(?:\s*[-–/:]\s*\d{2,4})?\s*:?\s*$/i.test(cleaned)) {
        return true;
    }
    if (!BARE_HEADER_TERM_RE.test(cleaned))
        return false;
    const remainder = cleaned
        .replace(ubRegExp(BARE_HEADER_TERM_RE.source, "gi"), " ")
        .replace(BARE_HEADER_QUALIFIER_RE, " ")
        .replace(/[\d\p{P}\p{S}]+/gu, " ")
        .trim();
    return !remainder || remainder.split(/\s+/).filter(Boolean).length <= 1;
}
/** Rejects bare header-only items (e.g. "Ugemenu" / "Madplan") lacking actionable detail. */
export function isBarePhotoHeaderAction(action) {
    if (action.deadline ||
        action.timePlace ||
        action.rsvpPhone ||
        action.mobilePayBox ||
        (action.amountDkk !== null && action.amountDkk !== undefined) ||
        action.url) {
        return false;
    }
    if (ACTION_CUE_RE.test(action.quote) ||
        HARD_DEADLINE_RE.test(action.quote) ||
        KL_OR_PHONE_OR_URL_RE.test(action.quote)) {
        return false;
    }
    const strippedTitle = action.title.replace(HEADER_LEAD_VERB_RE, "").trim();
    if (!isBarePhotoHeaderLine(strippedTitle))
        return false;
    const quoteLines = action.quote
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
    if (quoteLines.length === 0 ||
        quoteLines.every((l) => isBarePhotoHeaderLine(l))) {
        return true;
    }
    return MENU_DOC_RE.test(`${action.title} ${action.quote}`);
}
/** Filters institutional budget discussions, large accounting sums (>=10k), and board/tilsyn minutes. */
export function isInstitutionalBudgetOrGovernanceNoise(text) {
    if (!text || EXPLICIT_PARENT_ACTION_OVERRIDE_RE.test(text))
        return false;
    return (INSTITUTIONAL_LARGE_DKK_RE.test(text) ||
        INSTITUTIONAL_BUDGET_RE.test(text) ||
        INSTITUTIONAL_GOVERNANCE_RE.test(text));
}
const VENUE_CANTEEN_RE = /(?:mødested|sted|adresse|lokation)\s*:\s*kantine\w*/gi;
/** Filters informational canteen menu dish prices ("Boller i karry (25 kr.)", "Pris pr. portion: 28 kr."). */
export function isCanteenMenuPriceNoise(text) {
    if (!text || CANTEEN_OVERRIDE_RE.test(text) || HARD_DEADLINE_RE.test(text)) {
        return false;
    }
    const priceCheckText = stripGiftBudgetCaps(text);
    if (!DKK_AMOUNT_TOKEN_RE.test(priceCheckText))
        return false;
    if (PAREN_DISH_PRICE_RE.test(priceCheckText) ||
        PRIS_PR_PORTION_RE.test(priceCheckText)) {
        return true;
    }
    return (CANTEEN_FRAMING_RE.test(text.replace(VENUE_CANTEEN_RE, " ")) &&
        !PAYMENT_VERB_RE.test(text));
}
/** Filters undated optional parent help offers lacking explicit date, deadline, or payment demand. */
export function isUndatedOptionalVolunteerNoise(text) {
    if (!text || !VOLUNTEER_OFFER_RE.test(text))
        return false;
    if (extractExplicitDates(text, "2026-12-01").length > 0)
        return false;
    if (HARD_DEADLINE_RE.test(text) || ANY_PAY_CUE_RE.test(text))
        return false;
    return true;
}
const BARE_CONTACT_LINE_RE = /^\s*(?:direkte\s+)?(?:tlf\.?|telefon|mobil(?:nummer)?|kontakt(?:telefon)?)\s*:?\s*\+?\d[\d\s-]{5,15}\s*\.?\s*$/i;
const SINGLE_DAY_OR_TODAY_RE = wordWrap("mandag|tirsdag|onsdag|torsdag|fredag|lørdag|lordag|søndag|sondag|i\\s+dag|i\\s+morgen");
const FAGDAG_WORD_RE = wordWrap("(?:kommende|næste)?\\s*fagdag");
const CURRICULUM_ACTION_KEEP_RE = wordWrap("ud\\s+af\\s+huset|ekskursion|udflugt|medbring\\w*|husk|aflyst|aflysning|lukket|ændr\\w*|tidligt\\s+fri|skiftetøj|regntøj|badetøj|madpakke|drikkedunk");
const BARE_PICKUP_LINE_RE = ubRegExp(String.raw `^\s*(?:husk\s+(?:at\s+)?)?(?:afhent(?:e|ning(?:\s+af)?)|tider\s+for\s+afhentning(?:\w*\s+af)?)${UB_END}`, "i");
/** Filters bare OCR contact/phone lines (e.g. `Direkte tlf. 123 45678`). */
export function isBareContactLine(text) {
    return BARE_CONTACT_LINE_RE.test(text);
}
/** Strips bare OCR header/chrome lines while preserving lines immediately after labeled location headers. */
export function stripBarePhotoHeaderLines(para) {
    return para
        .split(/\r?\n/)
        .filter((line, idx, arr) => {
        const prev = (arr[idx - 1] ?? "").trim();
        if (/^(?:mødested|sted|adresse|lokation)\s*:\s*$/i.test(prev)) {
            return true;
        }
        return !isBarePhotoHeaderLine(line);
    })
        .join("\n")
        .trim();
}
const AULA_COMMENT_HEADER_LINE_RE = /^(?:(?:kommentar|svar)\s*:\s*(?:(?:lærer|pædagog|skoleleder|viceleder|afdelingsleder|leder|træner|forælder|kontaktforælder)\s+)?|(?:lærer|pædagog|skoleleder|viceleder|afdelingsleder|kontaktforælder)\s+)[^\n:]{1,50}?[-–]\s*(?:d\.?\s*)?\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?(?:\s*(?:kl\.?|@)?\s*\d{1,2}[:.]\d{2})?\s*(?::\s*|$)|^kommentar\s*:\s*/i;
/** Strips Aula thread comment attribution and timestamp headers (`Kommentar: Lærer ... - DD/MM kl. HH:MM:`) so post timestamps never pose as event dates or times. */
export function stripAulaCommentHeaders(text) {
    return text
        .split(/\r?\n/)
        .map((line) => line.replace(AULA_COMMENT_HEADER_LINE_RE, "").trim())
        .filter(Boolean)
        .join("\n");
}
const DATED_SCHOOL_EVENT_ANCHOR_RE = ubRegExp([
    wordWrap([
        "lucia(?:\\s*optog\\w*)?",
        "\\p{L}*gudstjeneste\\w*",
        "(?:besøg(?:er)?(?:\\s+(?:i|på))?|(?:skal|går|tager)\\s+(?:sammen\\s+)?(?:i|til)|i|til)\\s+\\p{L}*kirke(?:n)?",
        "bibliotek(?:et|sbøger\\w*)?",
        "skolebibliotek\\w*",
        "mini-?bib\\w*",
        "fælles\\s+morgenmad\\w*",
    ]).source,
    String.raw `${UB_START}morgenmad\w*${UB_END}(?=[^.!?\n]{0,40}${UB_START}(?:kl\.?|husk|medbring\w*|skriv(?:e|er)?\s+(?:jer|sig|dig)\s+på|tilmeld\w*|seddel|opgave)${UB_END})`,
    PARENT_SIGNUP_CUE_SOURCE,
].join("|"), "i");
/** True when a heuristic action has a hard payment, contact, URL, deadline, consent request, dated school event/sign-up, hand-in, special bring-day, or cinema excursion anchor immune to ONNX noise suppression. */
export function isHardAnchoredOnnxAction(action) {
    const combined = `${action.title} ${action.quote}`;
    const hasDatedSchoolAnchor = Boolean(action.date &&
        !isPastRecapNoise(combined) &&
        !IN_SCHOOL_VISITOR_RE.test(combined) &&
        (SPECIAL_BRING_DAY_RE.test(combined) ||
            DATED_SCHOOL_EVENT_ANCHOR_RE.test(combined) ||
            hasAssignmentHandinCue(combined) ||
            isHardAnchoredThemeDayOrPrep(combined)));
    return Boolean(action.mobilePayBox ||
        action.rsvpPhone ||
        action.url ||
        action.deadline ||
        hasExplicitConsentRequest(action.quote) ||
        hasDatedSchoolAnchor ||
        isBioExcursionText(action.quote) ||
        isBioExcursionText(action.title));
}
/** Filters undated curriculum announcements (`Kommende fagdag skal vi have dansk`) and undated bare pickup lines (`Afhente julesmåkage dej`). */
export function isUndatedCurriculumOrPickupNoise(text, meta) {
    if (!text)
        return false;
    if (meta?.date || meta?.deadline || meta?.timePlace)
        return false;
    if (extractExplicitDates(text, "2026-12-01").length > 0 ||
        findTimeExpression(text) !== null ||
        HARD_DEADLINE_RE.test(text) ||
        ANY_PAY_CUE_RE.test(text) ||
        extractDanishPhone(text) !== null ||
        extractMobilePayBox(text) !== null ||
        SINGLE_DAY_OR_TODAY_RE.test(text)) {
        return false;
    }
    if (FAGDAG_WORD_RE.test(text) && !CURRICULUM_ACTION_KEEP_RE.test(text)) {
        return true;
    }
    return BARE_PICKUP_LINE_RE.test(text);
}
/** Rejects short/garbled photo OCR fragments lacking any actionable cue or minimum readable prose. */
export function isUsablePhotoOcrText(rawText) {
    const norm = normalizeOcrText(rawText);
    if (!norm)
        return false;
    if (ACTION_CUE_RE.test(norm) ||
        HARD_DEADLINE_RE.test(norm) ||
        extractExplicitDates(norm, "2026-12-01").length > 0 ||
        findTimeExpression(norm) !== null ||
        extractDanishPhone(norm) !== null ||
        extractMobilePayBox(norm) !== null) {
        return true;
    }
    const compactLen = norm.replace(/\s+/g, "").length;
    const words3 = norm.match(/\p{L}{3,}/gu) ?? [];
    return compactLen >= 24 && words3.length >= 4;
}
