import { extractExplicitDates } from "./danish-date.js";
import { actionsMatchTopic, datedCoversUndatedChild, extractStemsFromText, isUndatedAction, pickPreferredQuote, } from "./dedupe-helpers.js";
import { stripAulaCommentHeaders } from "./heuristic-segment-flow.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
const PAYMENT_CORRECTION_RE = ubRegExp([
    String.raw `${UB_START}den\s+(?:rigtige|korrekte|nye|opdaterede)\s+(?:mobilepay|box|boks|kode|nr\.?|nummer|frist|deadline)${UB_END}`,
    String.raw `${UB_START}(?:rettelse|opdatering|korrektion|fejl|tastefejl|beklager|sorry|ups)${UB_END}[\s\S]{0,60}${UB_START}(?:mobilepay|box|boks|frist|deadline)${UB_END}`,
    String.raw `${UB_START}(?:mobilepay|box|boks|fristen|betalingsfristen|deadline)${UB_END}[\s\S]{0,25}${UB_START}(?:er\s+)?(?:rettet|ændret|forlænget|flyttet|opdateret)\s+til${UB_END}`,
    String.raw `${UB_START}(?:ny|forlænget|opdateret)\s+(?:mobilepay|box|boks|frist|deadline)${UB_END}`,
    String.raw `${UB_START}ikke\s+\d{4}[a-z]{0,3}${UB_END}[\s\S]{0,40}${UB_START}(?:men|i\s+stedet|den\s+rigtige)${UB_END}`,
].join("|"), "i");
const CORRECTION_TITLE_LEAD_RE = ubRegExp(String.raw `^(?:opdatering|rettelse|korrektion|beklager|ups|sorry|den\s+rigtige|ikke)${UB_END}`, "i");
const PAYMENT_TOPIC_RE = wordWrap("klassekasse\\w*|klassegave\\w*|lejrskole\\w*|klassefest\\w*|skolefest\\w*|skolemad|madordning\\w*|julefrokost\\w*|fodboldtur\\w*|udflugt\\w*|gave", "gi");
function paymentTopicSet(a) {
    const out = new Set();
    const text = `${a.title} ${a.quote}`;
    for (const m of text.matchAll(PAYMENT_TOPIC_RE)) {
        const tok = (m[0] ?? "").toLowerCase().replace(/(?:e|en|et|s)$/, "");
        if (tok)
            out.add(tok);
    }
    return out;
}
const TRAILING_SIGNOFF_RE = /\s+(?:på\s+forhånd\s+tak|tak|mvh\.?|kh\.?|dbh\.?|hilsen\s+\S+)\s*[.!]?\s*$/i;
const QUESTION_REPLY_RE = /[^?]\?\s*$/;
function isQuestionReplyAction(a) {
    const quote = a.quote.trim().replace(TRAILING_SIGNOFF_RE, "");
    const title = a.title.trim().replace(TRAILING_SIGNOFF_RE, "");
    return QUESTION_REPLY_RE.test(quote) || QUESTION_REPLY_RE.test(title);
}
function isPaymentCorrectionAction(a) {
    return (a.type === "betaling" &&
        !isQuestionReplyAction(a) &&
        PAYMENT_CORRECTION_RE.test(`${a.title} ${a.quote}`));
}
/** True when two `betaling` actions represent an initial payment and a correction/update comment for the same topic. */
export function isPaymentCorrectionPair(existing, item) {
    if (existing.type !== "betaling" || item.type !== "betaling")
        return false;
    const childOk = (existing.child ?? "") === (item.child ?? "") ||
        (isUndatedAction(existing) &&
            datedCoversUndatedChild(item.child, existing.child)) ||
        (isUndatedAction(item) &&
            datedCoversUndatedChild(existing.child, item.child));
    if (!childOk)
        return false;
    const eCorr = isPaymentCorrectionAction(existing);
    const iCorr = isPaymentCorrectionAction(item);
    const mentionsBox = (existing.mobilePayBox &&
        item.quote.toUpperCase().includes(existing.mobilePayBox)) ||
        (item.mobilePayBox &&
            existing.quote.toUpperCase().includes(item.mobilePayBox));
    if (!eCorr && !iCorr && !mentionsBox)
        return false;
    // A class can collect multiple independent fees into the same box.
    if (!eCorr &&
        !iCorr &&
        existing.deadline &&
        item.deadline &&
        existing.deadline !== item.deadline &&
        !isQuestionReplyAction(existing) &&
        !isQuestionReplyAction(item)) {
        return false;
    }
    if (mentionsBox)
        return true;
    const tA = paymentTopicSet(existing);
    const tB = paymentTopicSet(item);
    if (tA.size > 0 && tB.size > 0) {
        return [...tA].some((t) => tB.has(t));
    }
    return true;
}
/** Merges an initial `betaling` action with a correction comment, letting non-question corrections supersede. */
export function mergePaymentCorrectionPair(existing, item, buildSmsHref) {
    const eCorr = isPaymentCorrectionAction(existing);
    const iCorr = isPaymentCorrectionAction(item);
    const eQ = isQuestionReplyAction(existing);
    const iQ = isQuestionReplyAction(item);
    if (eQ !== iQ) {
        const winner = eQ ? item : existing;
        return {
            ...winner,
            id: winner.id,
            smsRsvpHref: buildSmsHref(winner.rsvpPhone, winner.title, winner.date),
        };
    }
    const itemHasPaySubstance = item.amountDkk !== null ||
        item.deadline !== null ||
        paymentTopicSet(item).size > 0;
    const [correction, original] = iCorr
        ? [item, existing]
        : eCorr
            ? [existing, item]
            : !eQ && !iQ && itemHasPaySubstance
                ? [item, existing]
                : [existing, item];
    const deadline = correction.deadline ?? original.deadline;
    const rawDate = correction.deadline
        ? null
        : (correction.date ?? original.date);
    const date = deadline !== null && rawDate === deadline ? null : rawDate;
    const title = !isPaymentCorrectionAction(original) &&
        CORRECTION_TITLE_LEAD_RE.test(correction.title)
        ? original.title
        : correction.title;
    const phone = correction.rsvpPhone ?? original.rsvpPhone;
    return {
        ...original,
        ...correction,
        id: original.id,
        title,
        date,
        deadline,
        timePlace: correction.timePlace ?? original.timePlace,
        rsvpPhone: phone,
        mobilePayBox: correction.mobilePayBox ?? original.mobilePayBox,
        amountDkk: correction.amountDkk ?? original.amountDkk,
        url: correction.url ?? original.url,
        quote: pickPreferredQuote(correction.quote, original.quote),
        smsRsvpHref: buildSmsHref(phone, title, date),
    };
}
const COMMENT_META_UPDATE_RE = ubRegExp(String.raw `^(?:kommentar|svar)\s*:.*?(?:opdatering|rettelse|lærer|pædagog)|^(?:opdatering|lille\s+opdatering)(?=\s*[:.,-]|\s+(?:om|vedr|angående|til)${UB_END}|$)`, "i");
const META_SUBSTANTIVE_CHANGE_RE = wordWrap("aflys\\w*|aflyst|udgår|lukket|flyttet|rykket|slå(?:et|s)\\s+sammen|ændret\\s+til|ny\\s+(?:tid|mødetid|dato|adresse)");
const PACKING_REMINDER_RE = wordWrap("madpakke|rygsæk\\w*|turtaske\\w*|drikkedunk|regntøj|regntæt\\w*|overtøj|gummistøvler|vandresko|skiftetøj|praktisk\\s+tøj|ekstra\\s+sokker|medbring\\w*");
const EXPLICIT_TODAY_WORD_RE = wordWrap("i\\s+dag|dagens|i\\s+aften");
function hasExplicitTodayAnchor(quote, todayIso) {
    const cleaned = stripAulaCommentHeaders(quote);
    if (EXPLICIT_TODAY_WORD_RE.test(cleaned))
        return true;
    if (cleaned.includes(todayIso))
        return true;
    return extractExplicitDates(cleaned, todayIso).includes(todayIso);
}
const THREAD_CANCEL_CUE_RE = wordWrap("aflys\\w*|aflyst|aflysning|udgår");
const THREAD_RESCHEDULE_RE = wordWrap("(?:flyttet|rykket|udsættes|udskudt)\\s+til");
const THREAD_CANCEL_NOISE_STEMS = new Set([
    "mandag",
    "tirsdag",
    "onsdag",
    "torsdag",
    "fredag",
    "lørdag",
    "søndag",
    "ændring",
    "aflyst",
    "aflys",
    "aflysning",
    "udgår",
    "kommentar",
    "opslag",
    "opdatering",
    "medbring",
    "elever",
    "elevern",
    "børn",
    "børnen",
    "forældre",
    "forældr",
    "klasse",
    "klass",
    "skole",
    "skol",
    "formiddag",
    "eftermiddag",
    "kraftig",
    "velkommen",
]);
function matchesCancelledTripTopic(item, cancel) {
    if (actionsMatchTopic(item, cancel))
        return true;
    const itemStems = extractStemsFromText(`${item.title} ${item.quote}`);
    const cancelStems = extractStemsFromText(`${cancel.title} ${cancel.quote}`);
    for (const stem of itemStems) {
        if ((stem.length >= 5 || stem === "svøm") &&
            !/^\d+$/.test(stem) &&
            !THREAD_CANCEL_NOISE_STEMS.has(stem) &&
            cancelStems.has(stem)) {
            return true;
        }
    }
    return false;
}
/** Drops duplicate comment/update meta-cards, cancelled same-topic trips, and binds packing reminders onto a single dated excursion. */
export function reconcileThreadActions(items, todayIso) {
    if (items.length <= 1)
        return items;
    const cancellations = items.filter((a) => a.type === "aendring" &&
        a.date !== null &&
        THREAD_CANCEL_CUE_RE.test(`${a.title} ${a.quote}`) &&
        !THREAD_RESCHEDULE_RE.test(`${a.title} ${a.quote}`));
    const withoutCancelledTrips = cancellations.length === 0
        ? items
        : items.filter((item) => {
            if ((item.type !== "tur" && item.type !== "husk") ||
                item.date === null ||
                item.deadline !== null) {
                return true;
            }
            return !cancellations.some((c) => c.date === item.date &&
                ((c.child ?? "") === (item.child ?? "") ||
                    datedCoversUndatedChild(c.child, item.child)) &&
                matchesCancelledTripTopic(item, c));
        });
    if (withoutCancelledTrips.length <= 1)
        return withoutCancelledTrips;
    const withoutCommentMeta = withoutCancelledTrips.filter((item, idx) => {
        if (!COMMENT_META_UPDATE_RE.test(item.title) &&
            !COMMENT_META_UPDATE_RE.test(item.quote)) {
            return true;
        }
        const text = `${item.title} ${item.quote}`;
        if (item.mobilePayBox !== null ||
            item.amountDkk !== null ||
            item.deadline !== null ||
            item.rsvpPhone !== null ||
            item.url !== null ||
            META_SUBSTANTIVE_CHANGE_RE.test(text) ||
            PACKING_REMINDER_RE.test(text)) {
            return true;
        }
        const hasPrimarySibling = withoutCancelledTrips.some((other, otherIdx) => {
            if (otherIdx === idx)
                return false;
            if (COMMENT_META_UPDATE_RE.test(other.title) ||
                COMMENT_META_UPDATE_RE.test(other.quote)) {
                return false;
            }
            return ((other.child ?? "") === (item.child ?? "") ||
                datedCoversUndatedChild(other.child, item.child));
        });
        if (!hasPrimarySibling)
            return true;
        const hasDistinctFutureDate = item.date !== null &&
            item.date !== todayIso &&
            !withoutCancelledTrips.some((other, i) => i !== idx && other.date === item.date);
        return hasDistinctFutureDate;
    });
    const turDates = [
        ...new Set(withoutCommentMeta
            .filter((a) => a.type === "tur" &&
            a.date !== null &&
            (!todayIso || a.date > todayIso))
            .map((a) => a.date)),
    ];
    const nonTodayDates = [
        ...new Set(withoutCommentMeta
            .map((a) => a.date)
            .filter((d) => d !== null && d !== todayIso)),
    ];
    if (turDates.length !== 1 || nonTodayDates.length !== 1) {
        return withoutCommentMeta;
    }
    const excursionDate = turDates[0];
    if (!excursionDate || nonTodayDates[0] !== excursionDate) {
        return withoutCommentMeta;
    }
    return withoutCommentMeta.map((item) => {
        if (item.type !== "husk" ||
            item.deadline !== null ||
            !PACKING_REMINDER_RE.test(`${item.title} ${item.quote}`)) {
            return item;
        }
        if (!withoutCommentMeta.some((trip) => trip.type === "tur" &&
            trip.date === excursionDate &&
            datedCoversUndatedChild(trip.child, item.child)))
            return item;
        const spuriousToday = Boolean(todayIso) &&
            item.date === todayIso &&
            !hasExplicitTodayAnchor(item.quote, todayIso);
        if (item.date !== null && !spuriousToday)
            return item;
        return { ...item, date: excursionDate };
    });
}
