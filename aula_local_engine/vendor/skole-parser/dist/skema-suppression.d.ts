import { type GearRule, type TimetableFallbackOptions } from "./skema-rules.ts";
import type { ExtractedAction, TimetableLesson } from "./types.ts";
export type UgeplanTimetableLesson = TimetableLesson & {
    sourceDocId?: string;
};
/** Returns true when a timetable lesson should be suppressed due to holiday, theme week, day off, or overlapping excursion. */
export declare function isDateSuppressedForLesson(lesson: TimetableLesson, lessons: TimetableLesson[], existingActions: ExtractedAction[], options?: TimetableFallbackOptions): boolean;
/** Returns true when a gear rule is already covered by a matching action title or cancelled for the lesson date/week. */
export declare function isRuleCoveredOrCancelled(lesson: TimetableLesson, rule: GearRule, existingActions: ExtractedAction[], options?: TimetableFallbackOptions): boolean;
