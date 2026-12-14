export declare const DEFAULT_CALENDAR_LOOKAHEAD_DAYS = 45;
export declare const IN_SCHOOL_VISITOR_RE: RegExp;
export declare const HARD_FUTURE_ACTION_RE: RegExp;
export declare const CALENDAR_MEETING_RE: RegExp;
/** Returns true for "mere info følger" / tentative "foreløbigt" save-the-dates lacking concrete prep. */
export declare function isSaveTheDateMereInfo(text: string): boolean;
/** Filters calendar titles so only actionable, non-placeholder entries within horizon surface. */
export declare function isActionableCalendarEntry(text: string, options?: {
    dateIso?: string;
    todayIso?: string;
    maxLookaheadDays?: number;
}): boolean;
/** Keeps Skole-hjem-samtale / meetings across normal horizon and caps other calendar entries to `<= maxLookaheadDays`. */
export declare function isWithinCalendarHorizon(dateIso: string, todayIso: string, text: string, maxLookaheadDays?: number): boolean;
/** Suppresses optional-if-you-have-it / prevented reassurance while keeping mandatory conditional instructions. */
export declare function isConditionalReassuranceNoise(text: string): boolean;
