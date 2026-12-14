import { actionsMatchTopic, datedCoversUndatedChild, inviteMatchesRicherEvent, isUndatedAction, richnessScore, } from "./dedupe-helpers.js";
import { analyzeFollowupDelta, extractDomainSet, hasConflictingDomain, isDisruptiveChangeAction, isFollowupReminderAction, setsOverlap, } from "./followup-delta.js";
import { wordWrap } from "./unicode-boundary.js";
export { analyzeFollowupDelta, isDisruptiveChangeAction, isFollowupReminderAction, };
const PASSIVE_CLASSMATE_BDAY_RE = /^(?:klasse)?kammerat\s+.+\s+har\s+fødselsdag$/i;
const SOCIAL_EVENT_RE = wordWrap("julehygge\\w*|julefrokost\\w*|juleklip\\w*|trivselsarrangement\\w*|klassefest\\w*|skolefest\\w*|forældremøde\\w*|forældrehygge\\w*|adventshygge\\w*|vinterfest\\w*|fødselsdag\\w*|udflugt\\w*|lejrskole\\w*|skovtur\\w*|lucia\\w*");
function sharesAnyDate(a, b) {
    const aDates = [a.date, a.deadline].filter((d) => d !== null);
    const bDates = [b.date, b.deadline].filter((d) => d !== null);
    return aDates.some((d) => bDates.includes(d));
}
function sameDateOrUndatedReminder(primary, reminder) {
    if (isUndatedAction(reminder) || sharesAnyDate(primary, reminder))
        return true;
    return Boolean(reminder.deadline !== null &&
        primary.deadline === null &&
        primary.date !== null &&
        reminder.deadline <= primary.date &&
        (actionsMatchTopic(primary, reminder) ||
            inviteMatchesRicherEvent(reminder, primary) ||
            setsOverlap(extractDomainSet(`${primary.title} ${primary.quote}`), extractDomainSet(`${reminder.title} ${reminder.quote}`))));
}
function isEligiblePrimary(candidate, reminder) {
    if (candidate.type === "aendring" ||
        candidate.source === "timetable" ||
        isUndatedAction(candidate)) {
        return false;
    }
    if (candidate.source === "calendar" &&
        PASSIVE_CLASSMATE_BDAY_RE.test(candidate.title)) {
        return false;
    }
    if (isFollowupReminderAction(candidate) &&
        richnessScore(candidate) <= richnessScore(reminder)) {
        return false;
    }
    return !hasConflictingDomain(candidate, reminder);
}
const isSocialOrRsvpPrimary = (p) => p.deadline !== null ||
    p.rsvpPhone !== null ||
    p.type === "foedselsdag" ||
    p.type === "tur" ||
    p.type === "svarfrist" ||
    SOCIAL_EVENT_RE.test(`${p.title} ${p.quote}`);
function pickBestCandidate(indices, working) {
    let bestIdx = null;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const idx of indices) {
        const item = working[idx];
        if (!item)
            continue;
        const score = richnessScore(item) + (item.source === "photo" ? 50 : 0);
        if (score > bestScore) {
            bestScore = score;
            bestIdx = idx;
        }
    }
    return bestIdx;
}
/** Folds pure follow-up reminders onto primary event cards while preserving any delta info. */
export function reconcileFollowupReminders(items, buildSmsHref, options) {
    if (items.length <= 1)
        return items;
    const srcMap = options?.actionSourceMap;
    const ctxMap = options?.sourceContextByKey;
    const working = [...items];
    const dropped = new Set();
    for (let idx = 0; idx < working.length; idx += 1) {
        if (dropped.has(idx))
            continue;
        const reminder = working[idx];
        if (!reminder)
            continue;
        const explicitReminder = isFollowupReminderAction(reminder);
        const remKey = srcMap?.[reminder.id];
        const isThreadPostSrc = Boolean(remKey && (remKey.startsWith("th:") || remKey.startsWith("post:")));
        const sameThreadSvarfrist = reminder.type === "svarfrist" &&
            reminder.source !== "photo" &&
            reminder.source !== "calendar" &&
            reminder.source !== "timetable" &&
            isThreadPostSrc;
        if (!explicitReminder && !sameThreadSvarfrist)
            continue;
        let primaryIdx = null;
        if (isThreadPostSrc && remKey) {
            const lag1 = [];
            for (let i = 0; i < working.length; i += 1) {
                if (i === idx || dropped.has(i))
                    continue;
                const p = working[i];
                if (!p || srcMap?.[p.id] !== remKey)
                    continue;
                if (!isEligiblePrimary(p, reminder))
                    continue;
                if (!datedCoversUndatedChild(p.child, reminder.child))
                    continue;
                if (!sameDateOrUndatedReminder(p, reminder))
                    continue;
                if (!explicitReminder &&
                    (!(p.source === "photo" || richnessScore(p) > richnessScore(reminder)) ||
                        !sharesAnyDate(p, reminder))) {
                    continue;
                }
                lag1.push(i);
            }
            primaryIdx = pickBestCandidate(lag1, working);
        }
        if (primaryIdx === null && explicitReminder) {
            const remCtxText = `${reminder.title} ${reminder.quote} ${remKey && ctxMap?.[remKey] ? ctxMap[remKey] : ""}`;
            const remWithCtx = { ...reminder, quote: remCtxText };
            const remDomains = extractDomainSet(remCtxText);
            const sameChildDayAll = [];
            const topicMatches = [];
            for (let i = 0; i < working.length; i += 1) {
                if (i === idx || dropped.has(i))
                    continue;
                const p = working[i];
                if (!p || !isEligiblePrimary(p, reminder))
                    continue;
                if (!datedCoversUndatedChild(p.child, reminder.child))
                    continue;
                if (!sameDateOrUndatedReminder(p, reminder))
                    continue;
                if (!isUndatedAction(reminder) &&
                    sharesAnyDate(p, reminder) &&
                    (p.child ?? "") === (reminder.child ?? "")) {
                    sameChildDayAll.push(i);
                }
                const pKey = srcMap?.[p.id];
                const pCtxText = `${p.title} ${p.quote} ${pKey && ctxMap?.[pKey] ? ctxMap[pKey] : ""}`;
                const pWithCtx = { ...p, quote: pCtxText };
                if (actionsMatchTopic(p, reminder) ||
                    inviteMatchesRicherEvent(reminder, p) ||
                    setsOverlap(extractDomainSet(pCtxText), remDomains) ||
                    actionsMatchTopic(pWithCtx, remWithCtx) ||
                    inviteMatchesRicherEvent(remWithCtx, pWithCtx)) {
                    topicMatches.push(i);
                }
            }
            if (topicMatches.length > 0) {
                primaryIdx = pickBestCandidate(topicMatches, working);
            }
            else if (sameChildDayAll.length === 1) {
                const onlyIdx = sameChildDayAll[0];
                const onlyPrimary = onlyIdx !== undefined ? working[onlyIdx] : undefined;
                if (onlyPrimary && isSocialOrRsvpPrimary(onlyPrimary)) {
                    primaryIdx = onlyIdx ?? null;
                }
            }
        }
        if (primaryIdx === null)
            continue;
        const target = working[primaryIdx];
        if (!target)
            continue;
        if (analyzeFollowupDelta(reminder, target).hasSubstantiveNewInfo)
            continue;
        const nextPhone = target.rsvpPhone ?? reminder.rsvpPhone;
        const nextDeadline = reminder.deadline !== null &&
            (target.deadline === null || reminder.deadline > target.deadline)
            ? reminder.deadline
            : target.deadline;
        working[primaryIdx] = {
            ...target,
            deadline: nextDeadline,
            timePlace: target.timePlace ?? reminder.timePlace,
            rsvpPhone: nextPhone,
            url: target.url ?? reminder.url,
            smsRsvpHref: buildSmsHref(nextPhone, target.title, target.date),
        };
        dropped.add(idx);
    }
    return working.filter((_, i) => !dropped.has(i));
}
