/**
 * Pure Danish Aula schedule, rollover, and presence-label helpers.
 * Zero Node built-ins and zero network calls.
 */
/** Monday=0 .. Sunday=6 Danish weekday display names. */
export declare const DANISH_WEEKDAYS: readonly ["Mandag", "Tirsdag", "Onsdag", "Torsdag", "Fredag", "Lørdag", "Søndag"];
/** Canonical Danish school timetable abbreviations -> clean parent-facing names. */
export declare const DANISH_SUBJECT_ABBREV_MAP: Readonly<Record<string, string>>;
export interface TimedTimetableLesson {
    subject: string;
    start?: string | null;
    end?: string | null;
    note?: string | null;
}
/**
 * Resolves the active school day ISO date, rolling Saturday/Sunday forward to Monday.
 * Examples:
 * - Friday + showTomorrow=true -> Monday
 * - Saturday + showTomorrow=false -> Monday
 * - Tuesday + showTomorrow=true -> Wednesday
 */
export declare function resolveNextSchoolDayIso(todayIso: string, showTomorrow: boolean): string;
/** Returns true when today or the flipped target date falls on a weekend (Sat/Sun). */
export declare function isWeekendRollover(todayIso: string, showTomorrow: boolean): boolean;
/** Formats a Danish active-day label: "I dag", "I morgen", or e.g. "Mandag 14/12". */
export declare function formatDanishActiveDayLabel(todayIso: string, activeDayIso: string): string;
/**
 * Strips Aula teacher/substitute suffixes after "," and expands common Danish
 * timetable abbreviations (e.g. "DAN, Anders Hansen" -> "Dansk").
 */
export declare function cleanDanishLessonSubject(rawSummary: string): string;
/** Returns true for co-teacher / support overlay subjects (PÆD, Støt, Støtte, TIMA). */
export declare function isCoTeacherOverlaySubject(subject: string): boolean;
/**
 * Cleans subjects, suppresses co-teacher overlays at occupied start slots,
 * deduplicates identical slots, and merges adjacent double lessons.
 */
export declare function consolidateTimetableLessons<T extends TimedTimetableLesson>(rawItems: readonly T[]): T[];
/**
 * Shortens Aula exitWith labels for compact parent UIs:
 * - "Anders Jensen (Far)" -> "Far"
 * - "Sofie Hansen" -> "Sofie"
 */
export declare function formatPickedUpShort(raw: string | null | undefined): string | null;
