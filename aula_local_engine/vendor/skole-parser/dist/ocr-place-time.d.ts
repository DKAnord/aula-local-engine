/** Returns true when an LLM-emitted field echoes prompt schema placeholder instructions. */
export declare function isPromptSchemaEcho(text: string): boolean;
/** Normalizes shout-case lines and standalone ALL-CAPS poster words (preserving SFO/SU). */
export declare function normalizePosterCase(text: string): string;
/** True when a line has >=4 letters and >=85% uppercase Danish characters. */
export declare function isAllCapsHeading(line: string): boolean;
/** Extracts a labeled, street, prepositional, or named venue/room place from text. */
export declare function extractPlaceFromText(text: string): string | null;
/** True when a segment is purely a departure/return timing sentence without independent pack/payment/event cues. */
export declare function isPureProseTimingSentence(text: string): boolean;
/** Masks validated prose departure/return clock tokens (e.g. `09.12` / `15.30`) with spaces before date scanning. */
export declare function maskProseClockTimes(text: string): string;
/** True when a time expression represents an explicit start-end clock range. */
export declare function isTimeRangeExpression(expr: string | null | undefined): boolean;
/** Merges an inherited time range onto an action's `timePlace` when it lacks a clock time. */
export declare function mergeTimeRangeIntoTimePlace(timePlace: string | null, inheritedRange: string | null, hasOwnTime: boolean): string | null;
/** Resolves unambiguous same-date or single-message time ranges for trip/pack segments lacking a clock time. */
export declare function createTimeRangeLookup(entries: ReadonlyArray<{
    dates: string[];
    timeRange: string | null;
}>): (itemDate: string | null, paraTimeRange: string | null) => string | null;
/** Indexes non-deadline dates and clock ranges per paragraph so `tur`/`husk` segments can inherit unambiguous trip hours. */
export declare function buildParagraphTimeRangeResolver(paras: readonly string[], deps: {
    stripHeader: (para: string) => string;
    findTime: (text: string) => string | null;
    extractDates: (text: string) => string[];
}): (itemDate: string | null, paraIndex: number) => string | null;
/** Finds a valid clock time, dot-separated time range, or prose departure/return pair using `dotGuard`. */
export declare function findTimeExpressionWithGuard(text: string, dotGuard: (h1: string, m1: string, h2: string, m2: string, before: string, after: string) => boolean): string | null;
/** Drops LLM time_place values that are purely payment, deadline, RSVP, date, or prompt-echo phrases. */
export declare function sanitizeLlmTimePlaceWithGuard(raw: string | null, hasExplicitDate: boolean, timeFinder: (t: string) => string | null): string | null;
