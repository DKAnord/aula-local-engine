import { classifySameDayBirthdayPair, extractPassiveCalendarBirthdayName, } from "./birthday-dedupe.js";
import { addDaysIso, diffDaysIso } from "./danish-date.js";
import { actionsMatchTopic, datedCoversUndatedChild, inviteMatchesRicherEvent, isGenericUndatedInviteAction, isRicherThanGenericInvite, isUnanchoredWeekend, isUndatedAction, pickPreferredQuote, richnessScore, splitChildTokens, } from "./dedupe-helpers.js";
import { analyzeFollowupDelta, isDisruptiveChangeAction, isFollowupReminderAction, reconcileFollowupReminders, } from "./followup-reconcile.js";
import { isPaymentCorrectionPair, mergePaymentCorrectionPair, reconcileThreadActions, } from "./payment-correction.js";
import { wordWrap } from "./unicode-boundary.js";
const UNRELATED_BDAY_RSVP_TOPIC_RE = wordWrap([
    "skole-?hjem",
    "ferie-?registrering",
    "månedsopgave\\w*",
    "klassekasse\\w*",
    "lejrskole\\w*",
    "vinterfest\\w*",
    "forældremøde\\w*",
    "skolefest\\w*",
    "julefrokost\\w*",
    "julehygge\\w*",
    "rundstykker",
    "morgenmad",
]);
export function buildSmsRsvpHref(phone, title, date) {
    if (!phone)
        return null;
    const dateTag = date
        ? ` (${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))})`
        : "";
    const body = `Hej! Vi kommer meget gerne til ${title}${dateTag}.`;
    return `sms:${phone}?body=${encodeURIComponent(body)}`;
}
export function mergePhotoEventAndRsvp(items) {
    const rsvpIdx = items.findIndex((a) => a.type === "svarfrist" &&
        (a.deadline !== null || a.rsvpPhone !== null) &&
        (a.date === null || a.date === a.deadline));
    const bdayPrimaryIdx = items.findIndex((a) => a.type === "foedselsdag" && a.date !== null && a.deadline === null);
    const primaryIdx = bdayPrimaryIdx >= 0
        ? bdayPrimaryIdx
        : items.findIndex((a) => a.date !== null && a.deadline === null && a.type !== "betaling");
    if (rsvpIdx < 0 || primaryIdx < 0 || rsvpIdx === primaryIdx)
        return items;
    const rsvp = items[rsvpIdx];
    const primary = items[primaryIdx];
    if (!rsvp || !primary)
        return items;
    if (!datedCoversUndatedChild(primary.child, rsvp.child))
        return items;
    if (primary.date && rsvp.deadline && rsvp.deadline > primary.date)
        return items;
    const mergedPhone = primary.rsvpPhone ?? rsvp.rsvpPhone;
    const merged = {
        ...primary,
        deadline: primary.deadline ?? rsvp.deadline,
        rsvpPhone: mergedPhone,
        url: primary.url ?? rsvp.url,
        smsRsvpHref: buildSmsRsvpHref(mergedPhone, primary.title, primary.date),
    };
    return items
        .map((item, idx) => (idx === primaryIdx ? merged : item))
        .filter((_, idx) => idx !== rsvpIdx);
}
/** Merges same-document birthday invitation and standalone SMS/SU RSVP deadline onto a single `foedselsdag` action. */
export function mergeSameDocBirthdayAndRsvp(items) {
    let out = [...items];
    for (let pass = 0; pass < items.length; pass += 1) {
        const rsvpIdx = out.findIndex((a) => a.type === "svarfrist" &&
            (a.deadline !== null || a.rsvpPhone !== null) &&
            (a.date === null || a.date === a.deadline) &&
            !UNRELATED_BDAY_RSVP_TOPIC_RE.test(`${a.title} ${a.quote}`));
        if (rsvpIdx < 0)
            break;
        const rsvp = out[rsvpIdx];
        if (!rsvp)
            break;
        const matchingBdayIndices = out
            .map((a, idx) => ({ a, idx }))
            .filter(({ a, idx }) => idx !== rsvpIdx &&
            a.type === "foedselsdag" &&
            datedCoversUndatedChild(a.child, rsvp.child) &&
            !(a.date && rsvp.deadline && rsvp.deadline > a.date));
        if (matchingBdayIndices.length !== 1)
            break;
        const target = matchingBdayIndices[0];
        if (!target)
            break;
        const mergedPhone = target.a.rsvpPhone ?? rsvp.rsvpPhone;
        const mergedDeadline = target.a.deadline ?? rsvp.deadline;
        const merged = {
            ...target.a,
            deadline: mergedDeadline,
            rsvpPhone: mergedPhone,
            url: target.a.url ?? rsvp.url,
            smsRsvpHref: buildSmsRsvpHref(mergedPhone, target.a.title, target.a.date),
        };
        out = out
            .map((item, idx) => (idx === target.idx ? merged : item))
            .filter((_, idx) => idx !== rsvpIdx);
    }
    return out;
}
function mergeDuplicatePair(a, b) {
    const aWeakWeekend = isUnanchoredWeekend(a);
    const bWeakWeekend = isUnanchoredWeekend(b);
    const aUndated = isUndatedAction(a);
    const bUndated = isUndatedAction(b);
    const aGenericInvite = isGenericUndatedInviteAction(a);
    const bGenericInvite = isGenericUndatedInviteAction(b);
    const aPassiveBday = Boolean(extractPassiveCalendarBirthdayName(a));
    const bPassiveBday = Boolean(extractPassiveCalendarBirthdayName(b));
    const [winner, loser] = aWeakWeekend !== bWeakWeekend
        ? aWeakWeekend
            ? [b, a]
            : [a, b]
        : aUndated !== bUndated
            ? aUndated
                ? [b, a]
                : [a, b]
            : aGenericInvite !== bGenericInvite
                ? aGenericInvite
                    ? [b, a]
                    : [a, b]
                : aPassiveBday !== bPassiveBday
                    ? aPassiveBday
                        ? [b, a]
                        : [a, b]
                    : richnessScore(a) >= richnessScore(b)
                        ? [a, b]
                        : [b, a];
    const mergedChild = winner.child?.trim() || loser.child?.trim() || undefined;
    const phone = winner.rsvpPhone ?? loser.rsvpPhone;
    const deadline = winner.deadline ?? loser.deadline;
    const rawDate = winner.date ?? loser.date;
    const date = winner.type === "svarfrist" && deadline !== null && rawDate === deadline
        ? null
        : rawDate;
    return {
        ...winner,
        ...(mergedChild ? { child: mergedChild } : {}),
        date,
        deadline,
        timePlace: winner.timePlace ?? loser.timePlace,
        rsvpPhone: phone,
        mobilePayBox: winner.mobilePayBox ?? loser.mobilePayBox,
        amountDkk: winner.amountDkk ?? loser.amountDkk,
        url: winner.url ?? loser.url,
        quote: pickPreferredQuote(winner.quote, loser.quote),
        smsRsvpHref: buildSmsRsvpHref(phone, winner.title, date),
    };
}
function sameDayPair(a, b) {
    const aDates = [a.date, a.deadline].filter((d) => d !== null);
    const bDates = [b.date, b.deadline].filter((d) => d !== null);
    return aDates.some((d) => bDates.includes(d));
}
function isWeekendSlipPair(a, b) {
    const aWeak = isUnanchoredWeekend(a);
    const bWeak = isUnanchoredWeekend(b);
    if (aWeak === bWeak)
        return false;
    const aDates = [a.date, a.deadline].filter((d) => d !== null);
    const bDates = [b.date, b.deadline].filter((d) => d !== null);
    for (const dA of aDates) {
        for (const dB of bDates) {
            try {
                if (Math.abs(diffDaysIso(dA, dB)) <= 2)
                    return true;
            }
            catch {
                // Ignore invalid dates
            }
        }
    }
    return false;
}
function isDuplicateMatch(existing, item) {
    if (existing.type !== item.type &&
        (isDisruptiveChangeAction(existing) || isDisruptiveChangeAction(item))) {
        return false;
    }
    const existingUndated = isUndatedAction(existing);
    const itemUndated = isUndatedAction(item);
    const existingGenericInvite = isGenericUndatedInviteAction(existing);
    const itemGenericInvite = isGenericUndatedInviteAction(item);
    if (existingGenericInvite !== itemGenericInvite) {
        const [invite, richer] = existingGenericInvite
            ? [existing, item]
            : [item, existing];
        if (isRicherThanGenericInvite(richer)) {
            const sameChildAndSource = !isUndatedAction(richer)
                ? datedCoversUndatedChild(richer.child, invite.child)
                : (richer.child ?? "") === (invite.child ?? "") &&
                    richer.source === invite.source;
            if (sameChildAndSource && inviteMatchesRicherEvent(invite, richer)) {
                return true;
            }
        }
    }
    if (existingUndated !== itemUndated) {
        const [dated, undated] = existingUndated
            ? [item, existing]
            : [existing, item];
        return (datedCoversUndatedChild(dated.child, undated.child) &&
            actionsMatchTopic(dated, undated));
    }
    if (existing.type === "foedselsdag" &&
        item.type === "foedselsdag" &&
        sameDayPair(existing, item)) {
        const bdayClass = classifySameDayBirthdayPair(existing, item);
        if (bdayClass === "match")
            return true;
        if (bdayClass === "distinct")
            return false;
    }
    if ((existing.child ?? "") !== (item.child ?? ""))
        return false;
    const sameDay = sameDayPair(existing, item) ||
        isWeekendSlipPair(existing, item) ||
        (existingUndated && itemUndated && existing.type === item.type);
    if (!sameDay)
        return false;
    if (!actionsMatchTopic(existing, item))
        return false;
    const [winner, loser] = richnessScore(existing) >= richnessScore(item)
        ? [existing, item]
        : [item, existing];
    if ((isFollowupReminderAction(loser) ||
        (winner.source === "photo" && loser.source !== "photo")) &&
        analyzeFollowupDelta(loser, winner).hasSubstantiveNewInfo) {
        return false;
    }
    return true;
}
export function dedupeActions(items, todayIso, options) {
    const out = [];
    for (const item of items) {
        const corrIdx = out.findIndex((existing) => isPaymentCorrectionPair(existing, item));
        if (corrIdx >= 0 && out[corrIdx]) {
            out[corrIdx] = mergePaymentCorrectionPair(out[corrIdx], item, buildSmsRsvpHref);
            continue;
        }
        const matchIdx = out.findIndex((existing) => isDuplicateMatch(existing, item));
        if (matchIdx >= 0 && out[matchIdx]) {
            out[matchIdx] = mergeDuplicatePair(out[matchIdx], item);
        }
        else {
            out.push(item);
        }
    }
    const withoutRedundantMulti = out.filter((item) => {
        const tokens = splitChildTokens(item.child);
        if (tokens.length < 2)
            return true;
        const itemUndated = isUndatedAction(item);
        const coveredByAllSiblings = tokens.every((tok) => out.some((other) => other !== item &&
            other.child?.trim().toLowerCase() === tok &&
            (itemUndated ? !isUndatedAction(other) : sameDayPair(other, item)) &&
            actionsMatchTopic(other, item)));
        return !coveredByAllSiblings;
    });
    const filtered = withoutRedundantMulti.filter((item) => {
        if (isUndatedAction(item))
            return true;
        const tokens = splitChildTokens(item.child);
        if (tokens.length !== 1 || !tokens[0])
            return true;
        const singleTok = tokens[0];
        return !withoutRedundantMulti.some((sup) => {
            if (sup === item || !sameDayPair(sup, item))
                return false;
            const supTokens = splitChildTokens(sup.child);
            return (supTokens.length >= 2 &&
                supTokens.includes(singleTok) &&
                actionsMatchTopic(sup, item));
        });
    });
    const afterFollowups = reconcileFollowupReminders(filtered, buildSmsRsvpHref, options);
    return reconcileThreadActions(afterFollowups, todayIso);
}
export function buildTomorrowSummary(actions, todayIso) {
    const tomorrow = addDaysIso(todayIso, 1);
    const matches = actions.filter((a) => a.date === tomorrow || a.deadline === tomorrow);
    if (matches.length === 0)
        return "Intet særligt til i morgen.";
    const parts = matches.map((a) => {
        const prefix = a.child ? `${a.child}: ` : "";
        const tag = a.deadline === tomorrow && a.date !== tomorrow ? " (frist)" : "";
        return `${prefix}${a.title}${tag}`;
    });
    if (parts.length > 3) {
        return `I morgen: ${parts.slice(0, 3).join(" · ")} (+${parts.length - 3} mere).`;
    }
    return `I morgen: ${parts.join(" · ")}.`;
}
