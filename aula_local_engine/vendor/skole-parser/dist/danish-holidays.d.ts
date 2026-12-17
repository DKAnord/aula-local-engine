/** Computes Gregorian Easter Sunday (`YYYY-MM-DD`) via the Meeus/Jones/Butcher algorithm. */
export declare function computeGregorianEasterIso(year: number): string;
/**
 * Returns the Danish public/school holiday name for a `YYYY-MM-DD` date, or `null`.
 * Covers nationwide Danish school-closed holidays: Nytårsdag, Skærtorsdag, Langfredag,
 * Påskedag, 2. påskedag, Kristi Himmelfartsdag, Pinsedag, 2. pinsedag, Grundlovsdag,
 * Juleaftensdag, 1./2. juledag, and Nytårsaftensdag.
 */
export declare function getDanishSchoolHolidayName(isoDate: string): string | null;
/** Returns true when `isoDate` is a nationwide Danish public or school-closed holiday. */
export declare function isDanishSchoolHoliday(isoDate: string): boolean;
/** Expands an inclusive `[startIso, endIso]` date span into daily ISO strings (bounded by `maxDays`). */
export declare function expandIsoDateRange(startIso: string, endIso: string, maxDays?: number): string[];
/**
 * Expands a calendar event span (`startRaw`..`endRaw`) into inclusive local ISO dates,
 * handling UTC `T00:00:00Z..T23:59:59Z` all-day encodings and exclusive `00:00` end times.
 */
export declare function expandCalendarSpanIsoDates(startRaw: string, endRaw: string | undefined, startIso: string, endIso: string | null, endTimeHHMM?: string | null, maxDays?: number): string[];
