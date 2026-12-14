import { ACTION_CUE_RE, HARD_DEADLINE_RE } from "./action-cues.js";
import { isGroundedAmountInSource, isGroundedMobilePayInSource, isGroundedRsvpPhoneInSource, } from "./contact-extractors.js";
import { addDaysIso, extractExplicitDates, parseIsoParts, } from "./danish-date.js";
import { stemDanishWord } from "./dedupe-helpers.js";
import { splitSentencesPreservingDanish } from "./flyer-helpers.js";
import { isCanteenMenuPriceNoise, isInstitutionalBudgetOrGovernanceNoise, } from "./governance-and-ocr-guards.js";
import { stripAulaCommentHeaders } from "./heuristic-segment-flow.js";
import { isProceedsToClassFundOnly, stripGiftBudgetCaps, } from "./noise-recap-guards.js";
import { isPromptSchemaEcho } from "./ocr-place-time.js";
import { snapTruncatedPrefix } from "./segment-helpers.js";
import { isBioExcursionText } from "./skema-rules.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
const WEEKDAYS = "søndag,mandag,tirsdag,onsdag,torsdag,fredag,lørdag".split(",");
const STOPWORDS = new Set("ikke skal alle meget gerne eller hvis efter inden senest denne dette disse deres vores jeres bliver have være kommer mere igen også hele bare fordi mens uden under mellem gennem omkring allerede alligevel kære husk mandag tirsdag onsdag torsdag fredag lørdag søndag".split(" "));
const DIRECT_PAYMENT_CUE_RE = ubRegExp(String.raw `${UB_START}(?:(?:ind|egen|tilbage)?betal\p{L}*|mobilepay|(?:box|boks)\s*(?:[:#-]\s*|(?:(?:er|bliver|blevet|hedder)(?:\s+(?:ændret|rettet|opdateret|flyttet)\s+til)?|(?:ændret|rettet|opdateret|flyttet)\s+til)\s+)?\d{4}[a-z]{0,3}|kr\.?|kroner|kontingent\p{L}*|udgift\p{L}*|opkræv\p{L}*|beløb\p{L}*|billet\p{L}*|pris\p{L}*|dkk)${UB_END}|\d\s*(?:,-|kr\.?|dkk)${UB_END}`, "i");
const KLASSEKASSE_SOURCE_RE = ubRegExp(String.raw `${UB_START}klassekasse\p{L}*${UB_END}`, "i");
const REL_TODAY_RE = wordWrap("i\\s+dag|dagens");
const REL_TOMORROW_RE = wordWrap("i\\s+morgen");
const DEADLINE_CUE_IN_SOURCE_RE = ubRegExp(String.raw `${UB_START}(?:senest|inden|sidste\s+frist|frist|deadline|s\.?\s*u\.?|svar\s+udbedes)${UB_END}`, "i");
const BARE_TRUNCATED_TUR_RE = ubRegExp(String.raw `${UB_START}tur\s+(?:til|i)(?:\s*(?:\.{2,}|$))`, "gi");
function hasConcreteGroundedActionCue(text) {
    const cleaned = text.replace(BARE_TRUNCATED_TUR_RE, " ");
    return (ACTION_CUE_RE.test(cleaned) ||
        HARD_DEADLINE_RE.test(cleaned) ||
        isBioExcursionText(cleaned));
}
function stemSet(text, minRaw, skipStop) {
    const out = new Set();
    for (const raw of text
        .toLowerCase()
        .match(skipStop ? /\p{L}+/gu : /[\p{L}0-9]{2,}/gu) ?? []) {
        if (raw.length < minRaw || (skipStop && STOPWORDS.has(raw)))
            continue;
        out.add(raw);
        const stem = stemDanishWord(raw);
        if (stem.length >= (skipStop ? 3 : 2) &&
            (!skipStop || !STOPWORDS.has(stem)))
            out.add(stem);
    }
    return out;
}
function dateInSource(iso, src, exp, today) {
    if (!iso)
        return false;
    if (src.includes(iso) || exp.includes(iso))
        return true;
    if (iso === today && REL_TODAY_RE.test(src))
        return true;
    if (iso === addDaysIso(today, 1) && REL_TOMORROW_RE.test(src))
        return true;
    const p = parseIsoParts(iso);
    const wd = p
        ? WEEKDAYS[new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()]
        : undefined;
    return wd
        ? wordWrap(wd === wd.replace("ø", "o") ? wd : `${wd}|${wd.replace("ø", "o")}`).test(src)
        : false;
}
function pickBestSentence(action, src, today) {
    const titleKeys = stemSet(action.title, 4, true);
    const sents = src
        .split(/\r?\n+/)
        .flatMap((l) => splitSentencesPreservingDanish(l));
    let [best, bestScore] = ["", 0];
    for (const cand of sents) {
        const cKeys = stemSet(cand, 4, true);
        let score = [...titleKeys].filter((k) => cKeys.has(k)).length * 2;
        const exp = extractExplicitDates(cand, today);
        if (dateInSource(action.date, cand, exp, today) ||
            dateInSource(action.deadline, cand, exp, today))
            score += 1;
        if (score > bestScore)
            [best, bestScore] = [cand, score];
    }
    return bestScore > 0
        ? snapTruncatedPrefix(best.replace(/\s+/g, " ").trim(), 220, 80)
        : "";
}
/** Returns true when `sourceText` contains any actionable payment or price cue (excluding proceeds-only klassekasse). */
export function hasPaymentCueInSource(sourceText) {
    if (isInstitutionalBudgetOrGovernanceNoise(sourceText) ||
        isCanteenMenuPriceNoise(sourceText)) {
        return false;
    }
    if (DIRECT_PAYMENT_CUE_RE.test(stripGiftBudgetCaps(sourceText)))
        return true;
    return (KLASSEKASSE_SOURCE_RE.test(sourceText) &&
        !isProceedsToClassFundOnly(sourceText));
}
/** Verifies extracted LLM action fields against `sourceText` and drops ungrounded hallucinations. */
export function groundExtractedActionWithSource(action, sourceText, todayIso) {
    if (isPromptSchemaEcho(action.title))
        return null;
    if (isInstitutionalBudgetOrGovernanceNoise(`${action.title} ${action.quote}`) ||
        isInstitutionalBudgetOrGovernanceNoise(sourceText)) {
        return null;
    }
    let { deadline, timePlace, amountDkk, mobilePayBox, rsvpPhone, smsRsvpHref, quote, } = action;
    if (timePlace && isPromptSchemaEcho(timePlace))
        timePlace = null;
    if (isPromptSchemaEcho(quote))
        quote = "";
    if (amountDkk !== null && !isGroundedAmountInSource(amountDkk, sourceText))
        amountDkk = null;
    if (mobilePayBox !== null &&
        !isGroundedMobilePayInSource(mobilePayBox, sourceText))
        mobilePayBox = null;
    if (action.type === "betaling" &&
        amountDkk === null &&
        mobilePayBox === null &&
        !hasPaymentCueInSource(sourceText)) {
        return null;
    }
    if (rsvpPhone !== null &&
        !isGroundedRsvpPhoneInSource(rsvpPhone, sourceText)) {
        rsvpPhone = null;
        smsRsvpHref = null;
    }
    const srcForDates = stripAulaCommentHeaders(sourceText);
    const srcExp = extractExplicitDates(srcForDates, todayIso);
    const hasExplicitTodayInSource = srcForDates.includes(todayIso) ||
        srcExp.includes(todayIso) ||
        REL_TODAY_RE.test(srcForDates);
    if (deadline === todayIso &&
        !DEADLINE_CUE_IN_SOURCE_RE.test(sourceText) &&
        !hasExplicitTodayInSource) {
        deadline = null;
    }
    const srcKeys = stemSet(sourceText, 4, true);
    const titleKeys = stemSet(action.title, 4, true);
    const hasTitleOverlap = [...titleKeys].some((k) => srcKeys.has(k));
    const hasContent = [...stemSet(`${action.title} ${quote}`, 4, true)].some((k) => srcKeys.has(k));
    const hasDate = dateInSource(action.date, srcForDates, srcExp, todayIso) ||
        dateInSource(deadline, srcForDates, srcExp, todayIso);
    if (!hasContent && !hasDate)
        return null;
    if (!hasDate && titleKeys.size > 0 && !hasTitleOverlap)
        return null;
    const quoteToks = quote.toLowerCase().match(/[\p{L}0-9]{2,}/gu) ?? [];
    const srcBag = stemSet(sourceText, 2, false);
    const matched = quoteToks.filter((t) => srcBag.has(t) || srcBag.has(stemDanishWord(t))).length;
    if (quoteToks.length === 0 || matched / quoteToks.length < 0.4) {
        quote = pickBestSentence({ ...action, deadline }, sourceText, todayIso);
    }
    if (action.date === null &&
        deadline === null &&
        amountDkk === null &&
        mobilePayBox === null &&
        rsvpPhone === null) {
        const actionText = `${action.title} ${quote}`;
        if (!quote ||
            !hasConcreteGroundedActionCue(quote) ||
            !hasConcreteGroundedActionCue(actionText)) {
            return null;
        }
    }
    return {
        ...action,
        deadline,
        timePlace,
        amountDkk,
        mobilePayBox,
        rsvpPhone,
        smsRsvpHref,
        quote,
    };
}
