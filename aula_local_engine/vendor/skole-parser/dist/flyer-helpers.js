import { ACTION_CUE_RE, HARD_DEADLINE_RE } from "./action-cues.js";
import { extractMobilePayBox } from "./contact-extractors.js";
import { extractExplicitDates, parseIsoParts } from "./danish-date.js";
import { INVITATION_FLYER_CUE_RE } from "./flyer-poster-title.js";
import { extractNonDeadlineEventDates, SU_DOTS_MASK_RE, unmaskDateScan as unmask, } from "./flyer-rsvp-reconcile.js";
import { isProceedsToClassFundOnly } from "./noise-recap-guards.js";
import { findTimeExpression } from "./ocr-clean.js";
import { BULLET_RE, CAP_WDAY_RE, isProseBreakOrHeader, joinSoftProseLineWraps, PACKING_COLON_HEADER_RE, } from "./pdf-layout-normalize.js";
import { isBioExcursionText } from "./skema-rules.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
export { buildInvitationPosterTitle, extractAllCapsPosterMedbringTitle, extractBirthdaySender, INVITATION_FLYER_CUE_RE, joinSoftPosterLineWraps, LEADING_DECORATIVE_EMOJI_RE, stripLeadingEmojiAndInviteBoilerplate, } from "./flyer-poster-title.js";
export { extractNonDeadlineEventDates };
export const SIGN_OFF_PARA_RE = /^(?:mange\s+hilsner|kærlig\s+hilsen|venlig\s+hilsen|de\s+bedste\s+hilsner|hilsner|hilsen|mvh(?![\p{L}\d_])|kh(?![\p{L}\d_])|dbh(?![\p{L}\d_])|fra(?=\s*[:,-]?\s*(?:\n\s*)?[A-ZÆØÅ][a-zæøå]{1,24}\s*[!.]?\s*$))/iu;
const KLASSEKASSE_OR_MP_RE = /(?<![\p{L}\d_])(?:klassekasse|mobilepay)(?![\p{L}\d_])/iu;
const PAYMENT_FLYER_CUE_RE = /(?<![\p{L}\d_])(?:(?:klassekasse\w*|mobilepay|indbetal\w*|betal(?:ing|es)?)(?![\p{L}\d_])|(?:pris|beløb)\s*:\s*\d)/iu;
const SECONDARY_PACK_CUE_RE = /(?<![\p{L}\d_])(?:medbring\w*|pakkeleg)(?![\p{L}\d_])/iu;
const DAY_OR_SLASH_DATE_LEAD_RE = /^(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|\d{1,2}[/.]\d{1,2})(?![\p{L}\d_])/iu;
const SENTENCE_ABBR_MASK_RE = /(?<![\p{L}\d_])(d|kl|su|s|nr|kr|ca|evt|pga|fx|tlf|ml|maks|max|bl\.a|f\.eks)\.(?=\s|$)/giu;
const ORDINAL_MONTH_MASK_RE = /(?<![\p{L}\d_])(\d{1,2})\.(?=\s+(?:jan|feb|mar|apr|maj|jun|jul|aug|sep|okt|nov|dec|klasse|årgang))/giu;
const CLAUSE_SPLIT_RE = /\s+(?=men\s+(?:ingen\s+idræt|ingen\s+svømning|aflyst|lukket)(?![\p{L}\d_])|tider\s+for\s+afhentning\w*)/iu;
const FOLLOW_UP_LEAD_RE = /^(?:indbetales|betales|sidste\s+frist(?:\s+er)?|frist(?:\s+er)?|deadline(?:\s+er)?|afleveres|bookes)(?![\p{L}\d_])/iu;
const FOLLOW_UP_PAY_RE = /^(?:pengene\s+går\s+til(?![\p{L}\d_])|(?:beløb(?:et)?|pris|betaling)\s*:|(?:mobilepay|overfør\w*|indbetal\w*|betales)(?![\p{L}\d_])|(?:du|i|man)\s+kan\s+overfør\w*(?![\p{L}\d_])|(?:beløb(?:et)?|pengene|bidrag(?:et)?)\s+(?:kan\s+)?(?:overfør|indbetal|betal)\w*(?![\p{L}\d_])|betaling\w*\s+(?:kan\s+)?(?:ske|foregår)(?![\p{L}\d_])|\d+\s*(?:kr\.?|dkk|,-)\s+(?:overfør|indbetal|betal)\w*(?![\p{L}\d_])|(?:overfør|indbetal|betal|send)\w*\s+(?:(?:gerne|venligst)\s+)?(?:\d|senest|inden|via|på|til)(?![\p{L}\d_])|(?:beløb(?:et)?\s+er\s+\d|via\s+mobilepay|(?:mobilepay|box|boks)(?:\s*(?:er|[:#-]))?\s*\d{4})(?![\p{L}\d_]))/iu;
export const PAY_TOPIC_CONTEXT_RE = /(?<![\p{L}\d_])(?:klassekasse\w*|klassegave\w*|betaling\w*|lejrskole\w*|mobilepay|samler\s+ind|indsamling\w*|julekurv\w*|fælles\s*(?:jule|afskeds)?gave\w*|julegave\w*|afskedsgave\w*)(?![\p{L}\d_])/iu;
const PACK_STOP_RE = /(?<![\p{L}\d_])(?:mobilepay|betal\w*|indbetal\w*|overfør\w*|klassekasse\w*|tilmelding|aflyst|lukket)(?![\p{L}\d_])|\d+\s*(?:,-|kr\.?|dkk)(?![\p{L}\d_])/iu;
const FOLLOW_UP_NEG_BRING_RE = /(?<![\p{L}\d_])skal\s+(?:alligevel\s+|dog\s+|heller\s+)?ikke(?![\p{L}\d_]).*(?<![\p{L}\d_])medbring/iu;
const FOLLOW_UP_CANCEL_RE = /(?<![\p{L}\d_])(?:ingen\s+(?:idræt|svømning|gymnastik|udeskole)|aflyst|aflysning|udgår|lukket|lukkedag\w*|lukker\s+tidligt)(?![\p{L}\d_])/iu;
/** Returns true when a photo slip is a single cohesive invitation/poster (<= 1 event date, no klassekasse or payment+pack split). */
export function isSingleCohesiveInvitationFlyer(text, todayIso = "2026-11-29") {
    if (!INVITATION_FLYER_CUE_RE.test(text) || KLASSEKASSE_OR_MP_RE.test(text))
        return false;
    if (PAYMENT_FLYER_CUE_RE.test(text) && SECONDARY_PACK_CUE_RE.test(text))
        return false;
    return extractNonDeadlineEventDates(text, todayIso).length <= 1;
}
function hasCompatiblePayTopic(topic, next) {
    if (!PAY_TOPIC_CONTEXT_RE.test(topic) || isProceedsToClassFundOnly(topic))
        return false;
    const [b1, b2] = [extractMobilePayBox(topic), extractMobilePayBox(next)];
    return !b1 || !b2 || b1 === b2;
}
/** True when a payment follow-up belongs with the preceding collection/payment topic without conflicting targets. */
export function isPaymentTopicFollowUp(topicText, followUpText) {
    const [topic, next] = [topicText.trim(), followUpText.trim()];
    if (!topic || !next || !hasCompatiblePayTopic(topic, next))
        return false;
    if (extractMobilePayBox(topic) && /\d+\s*(?:kr\.?|dkk|,-)/i.test(topic))
        return false;
    if (FOLLOW_UP_PAY_RE.test(next))
        return true;
    return (!/[.!?]$/.test(topic) &&
        topic.length <= 60 &&
        PAY_TOPIC_CONTEXT_RE.test(next) &&
        PACK_STOP_RE.test(next));
}
/** Merges adjacent prose sentences when a collection/payment topic is immediately followed by its payment details. */
export function mergeProsePaymentSentences(sentences) {
    const out = [];
    for (const s of sentences) {
        const prev = out[out.length - 1];
        if (prev && isPaymentTopicFollowUp(prev, s))
            out[out.length - 1] = `${prev} ${s}`;
        else
            out.push(s);
    }
    return out;
}
/** Folds bare packing-list colon headers into their following bullet items to prevent bare colon-header FPs. */
export function foldPackingColonHeaderLines(lines, todayIso = "2026-11-29") {
    const out = [];
    const isStop = (s) => [CAP_WDAY_RE, HARD_DEADLINE_RE, PACK_STOP_RE].some((r) => r.test(s)) ||
        extractExplicitDates(s, todayIso).length > 0;
    const skipNxt = (n) => isProseBreakOrHeader(n) || isStop(n) || isBioExcursionText(n);
    const bullet = (idx) => BULLET_RE.exec((lines[idx] ?? "").trim())?.[1]?.trim();
    for (let i = 0; i < lines.length; i += 1) {
        const line = (lines[i] ?? "").trim();
        if (!line || !PACKING_COLON_HEADER_RE.test(line)) {
            if (line)
                out.push(line);
            continue;
        }
        let b = bullet(i + 1);
        if (b) {
            const dated = isStop(b);
            const items = [];
            while (b && isStop(b) === dated) {
                items.push(b);
                i += 1;
                b = bullet(i + 1);
            }
            if (dated)
                for (const it of items)
                    out.push(`${line} ${it}`);
            else
                out.push(`${line} ${items.map((s, k) => (k + 1 < items.length ? s.replace(/[.,;]+$/, "") : s)).join(", ")}`);
            continue;
        }
        const nxt = (lines[i + 1] ?? "").trim();
        if (!nxt || nxt.length > 70 || skipNxt(nxt))
            continue;
        out.push(`${line} ${nxt}`);
        i += 1;
    }
    return out;
}
const DATE_OR_KL_RE = /(?:\d{1,2}[/.]\d{1,2}|(?<![\p{L}\d_])kl\.?\s*\d)/iu;
const LEAD_BULLET_RE = /^\s*[-–•*]\s+/;
const TIME_LINE_RE = /^\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2}$/;
/** Coalesces trailing sign-offs, slot lists, packing bullets, payment topics, and excursion times onto parents. */
export function coalesceParagraphs(rawParas, isPhoto) {
    const paras = [];
    const at = (k) => rawParas[k] ?? "";
    const takeWhile = (start, pred) => {
        const res = [];
        while (start + res.length < rawParas.length && pred(at(start + res.length)))
            res.push(at(start + res.length));
        return res;
    };
    const slotOk = (s) => s.length < 90 && DAY_OR_SLASH_DATE_LEAD_RE.test(s);
    for (let i = 0; i < rawParas.length; i += 1) {
        const cur = at(i);
        const prev = paras[paras.length - 1];
        const lastSign = i + 1 === rawParas.length && prev && cur.length < 100;
        if (lastSign && SIGN_OFF_PARA_RE.test(cur) && !DATE_OR_KL_RE.test(cur)) {
            paras[paras.length - 1] = `${prev}\n${cur}`;
            continue;
        }
        if (PACKING_COLON_HEADER_RE.test(cur.trim()) &&
            LEAD_BULLET_RE.test(at(i + 1))) {
            const bs = takeWhile(i + 1, (s) => LEAD_BULLET_RE.test(s));
            paras.push(`${cur.trim()}\n${bs.join("\n")}`);
            i += bs.length;
            continue;
        }
        const slots = !isPhoto && /:\s*$/.test(cur) ? takeWhile(i + 1, slotOk) : [];
        if (slots.length > 0) {
            paras.push(`${cur} ${slots.join(" · ")}`);
            i += slots.length;
            continue;
        }
        const nxt = at(i + 1);
        if (!isPhoto &&
            TIME_LINE_RE.test(nxt) &&
            isBioExcursionText(`${cur} ${nxt}`)) {
            paras.push(`${cur} ${nxt}`);
            i += 1;
            continue;
        }
        const tail = prev?.split(/(?<=[.!?])\s+|\r?\n/).at(-1) ?? "";
        const lead = cur.split(/\r?\n/)[0]?.trim() ?? "";
        const flatCur = cur.replace(/\s*\n\s*/g, " ").trim();
        const isShortFollow = !isPhoto &&
            cur.split(/\r?\n/).length <= 3 &&
            (VENUE_LEAD_LINE_RE.test(lead) || flatCur.length <= 120) &&
            isEventFollowUpForParent(tail, flatCur);
        if (prev && (isPaymentTopicFollowUp(tail, lead) || isShortFollow))
            paras[paras.length - 1] = `${prev}\n${cur}`;
        else
            paras.push(cur);
    }
    return isPhoto ? paras : paras.map(foldFollowUpLinesInPara);
}
const VENUE_COLON_RE = /(?:^|[^\p{L}])(?:mødested|sted|adresse|lokation)\s*:$/iu;
const VENUE_LEAD_LINE_RE = /^(?:mødested|sted|adresse|lokation)\s*:\s*\S/i;
const WDAY_FU_RE = wordWrap("mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|i\\s+dag|i\\s+morgen");
const ANAPH_CANCEL_S = `(?:${UB_START}(?:skal|behøver|må)\\s+(?:alligevel\\s+|dog\\s+|heller\\s+)?ikke\\s+(?:at\\s+)?medbring\\w*|${UB_START}skal\\s+ikke\\s+med${UB_END}|${UB_START}i\\s+stedet${UB_END}|${UB_START}derfor\\s+skolefri${UB_END}|${UB_START}denne\\s+(?:dag|mandag|tirsdag|onsdag|torsdag|fredag)${UB_END}[^.!?\\n]{0,60}${UB_START}(?:skolefri|almindelig\\s+(?:dansk|matematik|undervisning)|ikke\\s+(?:medbring\\w*|have${UB_END}|tage${UB_END}))${UB_END})`;
const DRESS_FU_S = `^(?:børnene|eleverne|alle(?:\\s+(?:børn|elever))?)\\s+(?:bedes|skal)\\s+(?:komme|møde(?:\\s+op)?)\\s+i\\s+[^\\n.!?]{2,60}${UB_START}denne\\s+(?:morgen|dag|formiddag|eftermiddag|aften)${UB_END}`;
const PACK_FU_S = `^(?:alle(?:\\s+(?:børn\\w*|elever\\w*))?(?:\\s+i\\s+\\d+\\.[a-zæøå])?|børnene|eleverne|hver\\s+(?:elev|familie|deltager)|hvert\\s+barn)\\s+(?:skal|bedes|må(?:\\s+(?:meget|rigtig))?\\s+gerne)\\s+(?:medbring\\w*|have(?:\\s+[\\p{L}\\d,-]+){1,10}\\s+med)${UB_END}`;
const [ANAPH_CANCEL_RE, DRESS_FU_RE, PACK_FU_RE] = [
    ubRegExp(ANAPH_CANCEL_S, "i"),
    ubRegExp(DRESS_FU_S, "i"),
    ubRegExp(PACK_FU_S, "i"),
];
const NO_BRING_DAY_RE = /^(?:børnene|eleverne|de)\s+(?:behøver|skal)\s+(?:heller\s+)?ikke\s+(?:at\s+)?(?:tage|medbringe|have)\s+[^\n.!?]{2,55}\s+denne\s+dag\.?$/i;
const SHORT_HUSK_FU_RE = /^husk\s+(?!(?:at\s+)?(?:melde|tilmeld|svar|betal|indbetal|overfør|frist|deadline|altid|at\s+give))[^.!?\n]{3,55}\.?$/i;
const TRIP_FU_RE = wordWrap("skovtur\\w*|udflugt\\w*|juleudflugt\\w*|ekskursion\\w*|lejrskole\\w*|båltur\\w*|snobrød|svømme\\w*|skøjte\\w*|udeskole|besøg\\s+(?:på|ved|hos)");
const SOC_FU_RE = wordWrap("julefrokost\\w*|påskefrokost\\w*|sommerfest\\w*|klassefest\\w*|fællesspisning\\w*|nissedag\\w*|forældrekaffe\\w*|forældrehygge\\w*|adventshygge\\w*|juleafslutning\\w*|lucia\\w*");
function isEventFollowUpForParent(prev, cur) {
    if (!prev || !cur || /\?\s*$/.test(prev))
        return false;
    if (HARD_DEADLINE_RE.test(cur) ||
        /\d{8}|https?:\/\//i.test(cur) ||
        PACK_STOP_RE.test(cur) ||
        extractExplicitDates(cur, "2026-12-01").length > 0)
        return false;
    const pDates = extractExplicitDates(prev, "2026-12-01");
    const hasDT = pDates.length > 0 || findTimeExpression(prev) !== null;
    const isPar = ACTION_CUE_RE.test(prev) ||
        isBioExcursionText(prev) ||
        SOC_FU_RE.test(prev);
    const s0 = cur.split(/(?<=[.!?])\s+/)[0] ?? cur;
    const okVenue = s0.length <= 65 && VENUE_LEAD_LINE_RE.test(s0);
    if (okVenue && !ACTION_CUE_RE.test(s0) && (hasDT || isPar))
        return true;
    if (FOLLOW_UP_CANCEL_RE.test(prev) && ANAPH_CANCEL_RE.test(cur))
        return true;
    if (prev.length >= 20 && NO_BRING_DAY_RE.test(cur))
        return true;
    if (pDates.length > 0 && DRESS_FU_RE.test(cur))
        return true;
    const okP = cur.length <= 120 &&
        !WDAY_FU_RE.test(cur) &&
        hasDT &&
        !PACK_STOP_RE.test(prev) &&
        isPar;
    const okShort = cur.length <= 65 && TRIP_FU_RE.test(prev);
    return (okP && (PACK_FU_RE.test(cur) || (okShort && SHORT_HUSK_FU_RE.test(cur))));
}
function foldFollowUpLinesInPara(para) {
    if (!para.includes("\n"))
        return para;
    const out = [];
    for (const raw of para.split("\n")) {
        const line = raw.trim();
        const prev = out[out.length - 1];
        const colonMeta = prev &&
            VENUE_COLON_RE.test(line) &&
            (ACTION_CUE_RE.test(prev) ||
                isBioExcursionText(prev) ||
                findTimeExpression(prev) !== null);
        if (prev &&
            line &&
            !BULLET_RE.test(line) &&
            !isProseBreakOrHeader(prev) &&
            (VENUE_COLON_RE.test(prev) ||
                colonMeta ||
                isEventFollowUpForParent(prev, line))) {
            out[out.length - 1] = `${prev} ${line}`;
        }
        else if (line)
            out.push(line);
    }
    return out.join("\n");
}
function mergeTrailingEventMetadataSentences(sentences) {
    const out = [];
    for (const cur of sentences) {
        const prev = out[out.length - 1];
        if (prev && isEventFollowUpForParent(prev, cur))
            out[out.length - 1] = `${prev} ${cur}`;
        else
            out.push(cur);
    }
    return out;
}
/** Splits prose into Danish sentences while joining soft line wraps and preserving abbreviations like d., kl., s.u., kr. */
export function splitSentencesPreservingDanish(text) {
    const p = "\uE000";
    const masked = joinSoftProseLineWraps(text)
        .replace(SU_DOTS_MASK_RE, (m) => m.replace(/\./g, p).replace(/\s+/g, ""))
        .replace(SENTENCE_ABBR_MASK_RE, `$1${p}`)
        .replace(ORDINAL_MONTH_MASK_RE, `$1${p}`);
    const raw = masked
        .split(/(?<=[.!?])\s+(?=[A-ZÆØÅ0-9\p{Extended_Pictographic}])|\n+/u)
        .flatMap((s) => s.split(CLAUSE_SPLIT_RE))
        .map((s) => unmask(s).trim())
        .filter(Boolean);
    return mergeTrailingEventMetadataSentences(raw);
}
const SHORT_BRING_RE = /^(?:husk\s+(?!at\s+(?:betale|tilmelde|melde|svare))|medbring)/i;
/** Returns true when a photo line is a direct follow-up (deadline, purpose, negated packing, payment detail, or short bring item). */
export function isPhotoBlockFollowUp(cleanLine, curJoined, curEventDates, lineEventDates) {
    if (lineEventDates.length > 0)
        return false;
    if (FOLLOW_UP_LEAD_RE.test(cleanLine) ||
        (FOLLOW_UP_PAY_RE.test(cleanLine) &&
            hasCompatiblePayTopic(curJoined, cleanLine)) ||
        (FOLLOW_UP_NEG_BRING_RE.test(cleanLine) &&
            FOLLOW_UP_CANCEL_RE.test(curJoined))) {
        return true;
    }
    const tail = curJoined.split(/\r?\n/).at(-1) ?? curJoined;
    if (COHESIVE_PAY_CUR_RE.test(tail) || /ønsker\s+man|pakkeleg/i.test(tail))
        return false;
    return (curEventDates.length > 0 &&
        cleanLine.length <= 55 &&
        SHORT_BRING_RE.test(cleanLine));
}
const COHESIVE_BRING_SPLIT_RE = /^(?:ønsker\s+man|hvis\s+man|medbring|alle\s+(?:bedes|skal)\s+medbring|husk\s+(?:at\s+)?medbring)/i;
const COHESIVE_PAY_CUR_RE = /(?<![\p{L}\d_])(?:mobilepay|indbetal\w*|betal(?:es)?)(?![\p{L}\d_])|\d+\s*(?:kr\.?|,-|dkk)/iu;
/** Returns true when a payment block should split before a secondary bring/pack or event line. */
export function isPaymentPackSplitLine(cleanLine, current, hasPhotoEventCue) {
    return (current.length > 0 &&
        current.some((c) => COHESIVE_PAY_CUR_RE.test(c)) &&
        (hasPhotoEventCue || COHESIVE_BRING_SPLIT_RE.test(cleanLine)));
}
/** Preserves an explicit `D/M` deadline hint in `rsvp_or_pay` when `quote` truncation cuts past an explicit deadline date. */
export function withTruncatedDeadlineHint(rsvpOrPay, quote, deadlineIso, anchorToday) {
    if (!deadlineIso || !quote.endsWith("…"))
        return rsvpOrPay;
    if (extractExplicitDates(quote, anchorToday).includes(deadlineIso))
        return rsvpOrPay;
    const p = parseIsoParts(deadlineIso);
    if (!p)
        return rsvpOrPay;
    const hint = `frist ${p.day}/${p.month}`;
    return rsvpOrPay ? `${rsvpOrPay} · ${hint}` : hint;
}
