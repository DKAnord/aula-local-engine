export { cleanDanishLessonSubject, consolidateTimetableLessons, DANISH_SUBJECT_ABBREV_MAP, DANISH_WEEKDAYS, formatDanishActiveDayLabel, formatPickedUpShort, isCoTeacherOverlaySubject, isWeekendRollover, resolveNextSchoolDayIso, type TimedTimetableLesson, } from "./aula-schedule-utils.ts";
export { classifyAudienceStream, deriveTimetableGearFallbacks, extractUgeplanTimetableLessons, type GearRule, type GearRuleId, resolveActionCompletionKind, resolveDefaultPlanWeek, type ShouldFlipToTomorrowInput, type ShouldFlipToTomorrowResult, shouldFlipToTomorrow, TIMETABLE_GEAR_RULES, } from "./daily-driver.ts";
export { getDanishSchoolHolidayName, isDanishSchoolHoliday, } from "./danish-holidays.ts";
export { type ReconcileFamilyAulaPlanParams, type ReconcileFamilyAulaPlanResult, type ReconcileMessageLike, type ReconcilePostLike, type ReconcilePresenceLike, reconcileFamilyAulaPlan, } from "./reconcile-plan.ts";
export type { TimetableFallbackOptions } from "./skema-rules.ts";
export type { ActionCompletionKind, AudienceStream, TimetableLesson, } from "./types.ts";
export type { UgeplanDocLike, UgeplanSectionInput } from "./ugeplan-signals.ts";
