import type { ActionCompletionKind, AudienceStream, ExtractedAction, TimetableLesson } from "./types.ts";
export declare const THEME_WEEK_RE: RegExp;
export declare const NON_PE_MOVEMENT_RE: RegExp;
export declare const PE_SUBJECT_RE: RegExp;
export declare const PE_STRICT_SKEMA_RE: RegExp;
export declare const PE_UGEPLAN_PRESENCE_RE: RegExp;
export declare const EXCURSION_CUE_RE: RegExp;
/** Recognizes cinema excursions (`Biograf`, `i bio`, `Bio 10:00-13:00`) while ignoring short `BIO` biology slots. */
export declare function isBioExcursionText(text: string): boolean;
export type GearRuleId = "idraet" | "svoemning" | "udeskole" | "bibliotek";
export interface GearRule {
    id: GearRuleId | (string & {});
    subjectRe: RegExp;
    keywordRe: RegExp;
    title: string;
    quote: string;
}
export declare const BIBLIOTEK_SUBJECT_RE: RegExp;
export declare const BIBLIOTEK_KEYWORD_RE: RegExp;
export declare const LESSON_CANCEL_RE: RegExp;
export type GearSeed = readonly [GearRuleId, RegExp, RegExp, string, string];
export declare const GEAR_RULE_SEEDS: GearSeed[];
export interface TimetableFallbackOptions {
    themeWeeks?: Array<{
        child?: string;
        isoWeek: string;
    }>;
    offDates?: Array<{
        child?: string;
        date: string;
    }>;
    excursionDates?: Array<{
        child?: string;
        date: string;
    }>;
    suppressedGearKeys?: Set<string>;
    cancelledRules?: Array<{
        child?: string;
        date?: string;
        isoWeek?: string;
        text: string;
    }>;
    gearRules?: GearRule[];
}
/** Splits parent admin deadlines/payments from child bag-packing actions. */
export declare function classifyAudienceStream(action: ExtractedAction): AudienceStream;
/**
 * Classifies how an extracted action should be marked done:
 * - "udfoert": parent admin/RSVP/payment/birthday or homework task
 * - "pakket": physical bag/wear item or timetable gear reminder
 * - "set": informational awareness item ("might need to know")
 */
export declare function resolveActionCompletionKind(action: ExtractedAction): ActionCompletionKind;
export declare function isThemeWeekText(text: string): boolean;
export declare function isExcursionText(text: string): boolean;
export declare function isDayOffText(text: string): boolean;
export declare function isCancellationText(text: string): boolean;
/** True when a timetable lesson is cancelled via explicit flag or text marker. */
export declare function isCancelledTimetableLesson(lesson: TimetableLesson & {
    cancelled?: boolean;
    isCancelled?: boolean;
    rawTitle?: string;
}): boolean;
/** Matches single-child, multi-child ("Alma & Emil"), or unscoped child labels. */
export declare function actionMatchesChild(actionChild: string | undefined, targetChild: string | undefined): boolean;
/** Computes ISO week string (e.g. "2026-W49") for any valid YYYY-MM-DD date. */
export declare function getIsoWeekForDate(isoDate: string): string | null;
export declare function isHomeworkLektierAction(action: ExtractedAction): boolean;
/** Priority rank on same date: 0=aendring, 1=tur, 2=Gå-selv, 3=husk/kid_packing, 4=admin, 5=lektier. */
export declare function getActionPriorityRank(action: ExtractedAction): number;
/** Sorts actions chronologically and prioritizes changes, trips, Gå-selv, and packing over homework. */
export declare function sortActionsByPriority(actions: ExtractedAction[], todayIso?: string): ExtractedAction[];
