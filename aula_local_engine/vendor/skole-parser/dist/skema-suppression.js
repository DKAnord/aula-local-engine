import { isDanishSchoolHoliday } from "./danish-holidays.js";
import { areLessonSlotsDisjoint, parseLessonSlotMinutes, } from "./excursion-guards.js";
import { actionMatchesChild, getIsoWeekForDate, isCancellationText, isCancelledTimetableLesson, isDayOffText, isExcursionText, } from "./skema-rules.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
const WEEK_NUM_RE = ubRegExp(String.raw `${UB_START}uge\s*(\d{1,2})${UB_END}`, "i");
const BIO_CODE_RE = wordWrap("BIO", "");
function matchesWeekScope(text, lessonIsoWeek) {
    const weekNumMatch = WEEK_NUM_RE.exec(text);
    if (!weekNumMatch?.[1] || !lessonIsoWeek)
        return true;
    return lessonIsoWeek.endsWith(`-W${weekNumMatch[1].padStart(2, "0")}`);
}
function isLessonExcursion(l) {
    if (isCancelledTimetableLesson(l))
        return false;
    if (isExcursionText(l.subject))
        return true;
    const slot = parseLessonSlotMinutes(l.note);
    return Boolean(slot &&
        slot.end - slot.start >= 90 &&
        !BIO_CODE_RE.test(l.subject) &&
        isExcursionText(`${l.subject} ${l.note ?? ""}`));
}
const EXPLICIT_CANCEL_MARKER_RE = wordWrap("aflyst\\w*|cancelled");
function isLessonMarkedCancelledOnly(lesson) {
    return (lesson.cancelled === true ||
        lesson.isCancelled === true ||
        EXPLICIT_CANCEL_MARKER_RE.test(lesson.subject));
}
/** Returns true when a timetable lesson should be suppressed due to holiday, theme week, day off, or overlapping excursion. */
export function isDateSuppressedForLesson(lesson, lessons, existingActions, options) {
    if (isDanishSchoolHoliday(lesson.date)) {
        return true;
    }
    const lessonIsoWeek = getIsoWeekForDate(lesson.date);
    if (lessonIsoWeek &&
        options?.themeWeeks?.some((tw) => tw.isoWeek === lessonIsoWeek &&
            actionMatchesChild(tw.child, lesson.child))) {
        return true;
    }
    if (options?.offDates?.some((b) => b.date === lesson.date && actionMatchesChild(b.child, lesson.child))) {
        return true;
    }
    if (lessons.some((l) => l.date === lesson.date &&
        actionMatchesChild(l.child, lesson.child) &&
        !isLessonMarkedCancelledOnly(l) &&
        isDayOffText(l.subject))) {
        return true;
    }
    if (existingActions.some((action) => action.date === lesson.date &&
        actionMatchesChild(action.child, lesson.child) &&
        isDayOffText(`${action.title} ${action.quote}`))) {
        return true;
    }
    if (lesson.sourceDocId) {
        return false;
    }
    const lessonSlot = parseLessonSlotMinutes(lesson.note);
    const sameDateExcursionLessons = lessons.filter((l) => l.date === lesson.date &&
        actionMatchesChild(l.child, lesson.child) &&
        isLessonExcursion(l));
    if (sameDateExcursionLessons.some((l) => !areLessonSlotsDisjoint(lessonSlot, parseLessonSlotMinutes(l.note) ?? parseLessonSlotMinutes(l.subject)))) {
        return true;
    }
    const hasUnresolvedExistingExcursion = existingActions.some((action) => {
        if (action.date !== lesson.date)
            return false;
        if (!actionMatchesChild(action.child, lesson.child))
            return false;
        const text = `${action.title} ${action.quote}`;
        if (action.type !== "tur" && !isExcursionText(text))
            return false;
        const actionSlot = parseLessonSlotMinutes(action.timePlace) ?? parseLessonSlotMinutes(text);
        return !areLessonSlotsDisjoint(lessonSlot, actionSlot);
    });
    if (hasUnresolvedExistingExcursion) {
        return true;
    }
    const hasExcursionDateBlock = options?.excursionDates?.some((b) => b.date === lesson.date && actionMatchesChild(b.child, lesson.child));
    if (hasExcursionDateBlock) {
        const allDisjointFromLesson = sameDateExcursionLessons.length > 0 &&
            sameDateExcursionLessons.every((l) => areLessonSlotsDisjoint(lessonSlot, parseLessonSlotMinutes(l.note) ?? parseLessonSlotMinutes(l.subject)));
        if (!allDisjointFromLesson)
            return true;
    }
    return false;
}
/** Returns true when a gear rule is already covered by a matching action title or cancelled for the lesson date/week. */
export function isRuleCoveredOrCancelled(lesson, rule, existingActions, options) {
    const childKey = (lesson.child ?? "").trim().toLowerCase();
    if (options?.suppressedGearKeys?.has(`${childKey}|${lesson.date}|${rule.id}`)) {
        return true;
    }
    const lessonIsoWeek = getIsoWeekForDate(lesson.date);
    if (options?.cancelledRules?.some((c) => {
        if (!actionMatchesChild(c.child, lesson.child))
            return false;
        if (c.date && c.date !== lesson.date)
            return false;
        if (!c.date && c.isoWeek && c.isoWeek !== lessonIsoWeek)
            return false;
        return rule.keywordRe.test(c.text) && isCancellationText(c.text);
    })) {
        return true;
    }
    return existingActions.some((action) => {
        if (!actionMatchesChild(action.child, lesson.child))
            return false;
        const text = `${action.title} ${action.quote}`;
        if (action.date === lesson.date || action.deadline === lesson.date) {
            return isCancellationText(text)
                ? rule.keywordRe.test(text)
                : rule.keywordRe.test(action.title);
        }
        if (action.type === "aendring" && action.date === null) {
            return (rule.keywordRe.test(text) &&
                isCancellationText(text) &&
                matchesWeekScope(text, lessonIsoWeek));
        }
        return false;
    });
}
