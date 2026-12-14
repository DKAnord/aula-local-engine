import type { ExtractedAction } from "./types.ts";
export declare const SU_DOTS_MASK_RE: RegExp;
export declare const unmaskDateScan: (s: string) => string;
/** True when a top-of-letter line only states a document date equal to `todayIso`. */
export declare function isTopLetterHeaderTodayLine(trimmed: string, nonEmptyIdx: number, nextNonEmpty: string, lineHits: Array<{
    iso: string;
    dl: boolean;
    before: string;
    after: string;
}>, todayIso: string): boolean;
/** Collects distinct explicit non-deadline event ISO dates from a flyer/slip, skipping standalone top header dates equal to `todayIso`. */
export declare function extractNonDeadlineEventDates(text: string, todayIso: string): string[];
/** True when text contains a year-qualified date matching `todayIso` without an adjacent clock time. */
export declare function hasBareHeaderYearTodayToken(text: string, todayIso: string): boolean;
/** Folds topic-matched or adjacent SMS RSVPs onto compatible prose social/event `husk` cards. */
export declare function mergeProseEventAndRsvp(items: ExtractedAction[]): ExtractedAction[];
