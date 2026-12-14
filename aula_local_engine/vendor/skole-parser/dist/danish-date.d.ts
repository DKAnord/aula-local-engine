import { addDaysIso, coerceNullString, diffDaysIso, extractMonthlyOrdinalPhrase, parseIsoParts, resolveMonthlyOrdinalWeekday, resolveRecurringMonthlyWeekday, resolveSchoolYearDate } from "./iso-date.ts";
export { addDaysIso, coerceNullString, diffDaysIso, extractMonthlyOrdinalPhrase, parseIsoParts, resolveMonthlyOrdinalWeekday, resolveRecurringMonthlyWeekday, resolveSchoolYearDate, };
export declare const AULA_POST_META_LINE_RE: RegExp;
export declare const RSVP_FOER_DEADLINE_SOURCE: string;
/** Replaces time-range abbreviation `ml.` ("mellem") before clock times so preceding slash dates are not rejected as milliliters (`ml`). */
export declare function normalizeMellemAbbrBeforeClock(text: string): string;
/** Returns true when text immediately following a `N/M` slash token indicates a fraction, grade, or speed unit rather than a date. */
export declare function isNonDateSlashUnitAfter(after: string): boolean;
/** Returns true when text immediately preceding a `N.M` dot token indicates a chapter, section, task, page, or clock marker. */
export declare function isNonDateDotPrefixBefore(before: string): boolean;
export declare function extractExplicitDates(text: string, todayIso: string): string[];
export interface DanishDateOptions {
    allowRollForward?: boolean;
    rollForwardToday?: string;
    recurringRefToday?: string;
}
export declare function parseDanishDate(raw: string | null | undefined, todayIso: string, weekStartIso?: string, options?: DanishDateOptions): string | null;
/**
 * Resolves multi-weekday Danish sentences (e.g. "byttet rundt tirsdag og torsdag,
 * husk biblioteksbøger torsdag") to the upcoming weekday when `rollForwardToday` applies.
 */
export declare function parseLatestUpcomingWeekday(text: string, anchorToday: string, anchorWeekStart: string | undefined, rollForwardToday: string | undefined, recurringRefToday?: string): string | null;
export { groundDate, snapHallucinatedYear } from "./date-grounding.ts";
export declare function extractDeadlineFromText(text: string, todayIso: string, weekStartIso?: string, options?: DanishDateOptions): string | null;
