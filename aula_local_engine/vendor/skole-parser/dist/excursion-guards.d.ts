export interface LessonSlotMinutes {
    start: number;
    end: number;
}
export declare const ROUTINE_HOMEWORK_EXCURSION_SKIP_RE: RegExp;
/** Strips quoted book/story/film titles before excursion cue detection. */
export declare function stripQuotedTitles(text: string): string;
/** True on routine textbook/workbook homework lines that must not mark excursion days. */
export declare function isRoutineHomeworkExcursionLine(text: string): boolean;
/** Suppresses routine textbook/workbook homework ("laves inden fredag") unless it carries formal submission or bring cues. */
export declare function isRoutineHomeworkOnly(text: string): boolean;
/** Parses `HH:MM-HH:MM` or `HH.MM-HH.MM` lesson/event time slots into minutes since midnight. */
export declare function parseLessonSlotMinutes(text?: string | null): LessonSlotMinutes | null;
/** Parses excursion range slots or open-ended start times ("afgang kl. 12:00") so half-day trips keep morning PE. */
export declare function parseExcursionSlotMinutes(text?: string | null): LessonSlotMinutes | null;
/** True only when both slots exist and do not overlap (`endA <= startB || endB <= startA`). */
export declare function areLessonSlotsDisjoint(a: LessonSlotMinutes | null, b: LessonSlotMinutes | null): boolean;
/** True when text explicitly says gear/items do NOT need to be brought. */
export declare function isNegatedPackingText(text: string): boolean;
/** Extracts the concrete packing item when a segment combines a schedule swap with a bag requirement. */
export declare function extractSubjectSwapPackingItem(text: string): string | null;
/** Filters single-question parent replies ("Skal børnene have noget særligt med...?") while keeping teacher "??" emoji artifacts and directives. */
export declare function isParentQuestionNoise(text: string): boolean;
/** True only when an undated ONNX-rescued `husk` line carries an explicit bring/prep imperative and a concrete gear object. */
export declare function isActionableUndatedOnnxHusk(text: string): boolean;
/** Filters short parent acknowledgement replies ("Top, vi pakker en gammel skjorte i tasken!"). */
export declare function isParentAckReplyNoise(text: string): boolean;
