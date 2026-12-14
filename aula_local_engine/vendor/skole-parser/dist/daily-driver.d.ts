import { type GearRule, type TimetableFallbackOptions } from "./skema-rules.ts";
import { type UgeplanTimetableLesson } from "./skema-suppression.ts";
import type { ActionSource, ExtractedAction } from "./types.ts";
export { type LessonSlotMinutes, parseLessonSlotMinutes, } from "./excursion-guards.ts";
export { classifyAudienceStream, type GearRule, type GearRuleId, resolveActionCompletionKind, type TimetableFallbackOptions, } from "./skema-rules.ts";
export type { UgeplanTimetableLesson };
export declare const TIMETABLE_GEAR_RULES: GearRule[];
export declare const UGEPLAN_GEAR_RULES: GearRule[];
/** Extracts structured TimetableLesson entries from ugeplan day-schedule blocks (e.g. "Mandag 30/11\n08:00-08:45 Idræt"). */
export declare function extractUgeplanTimetableLessons(rawText: string, anchorTodayIso: string, child?: string, sourceDocId?: string): UgeplanTimetableLesson[];
/**
 * Adds deterministic gear reminders from native school timetables or ugeplan slots
 * unless existing actions, excursions, cancellations, days off, or theme weeks suppress them.
 */
export declare function deriveTimetableGearFallbacks(lessons: UgeplanTimetableLesson[], existingActions: ExtractedAction[], options?: TimetableFallbackOptions & {
    source?: ActionSource;
}): ExtractedAction[];
export interface ShouldFlipToTomorrowInput {
    presenceState?: string | null;
    isEveningWindow?: boolean;
    checkedOutStates?: Iterable<string>;
    noisyPresenceStates?: Iterable<string>;
}
export interface ShouldFlipToTomorrowResult {
    showTomorrow: boolean;
    reason: "picked_up" | "evening" | "today";
}
/**
 * Flips daily prep view to tomorrow once kids are picked up / checked out
 * or during the family's evening window, ignoring noisy rollover states.
 */
export declare function shouldFlipToTomorrow(input: ShouldFlipToTomorrowInput): ShouldFlipToTomorrowResult;
/** Defaults weekly letter view to next week on Saturday (6) and Sunday (0). */
export declare function resolveDefaultPlanWeek(dayOfWeek: number): "denne_uge" | "naeste_uge";
