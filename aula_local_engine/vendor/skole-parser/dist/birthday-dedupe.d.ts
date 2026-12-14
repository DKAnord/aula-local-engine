import type { ExtractedAction } from "./types.ts";
/** Extracts the classmate name from a passive Aula calendar birthday action. */
export declare function extractPassiveCalendarBirthdayName(action: ExtractedAction): string | null;
/**
 * Classifies a same-day pair of `foedselsdag` actions when at least one is a
 * passive Aula calendar classmate birthday:
 * - `"match"`: same classmate (including unattributed photo/manual invite -> inherits child)
 * - `"distinct"`: different classmates or different children (never merge on generic `fødselsdag` stem)
 * - `"fallback"`: neither is a passive calendar classmate birthday (defer to standard dedupe)
 */
export declare function classifySameDayBirthdayPair(a: ExtractedAction, b: ExtractedAction): "match" | "distinct" | "fallback";
