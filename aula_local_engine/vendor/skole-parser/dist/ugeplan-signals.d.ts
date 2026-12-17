import { type TimetableFallbackOptions } from "./skema-rules.ts";
import type { ExtractedAction } from "./types.ts";
import { GENERELT_HEADING_RE, getMondayOfIsoWeekUtc, hasSubstantiveDailyContent, partitionUgeplanSections, resolveScopedIsoWeek, type UgeplanSectionInput } from "./ugeplan-week-utils.ts";
export { GENERELT_HEADING_RE, getMondayOfIsoWeekUtc, hasSubstantiveDailyContent, partitionUgeplanSections, resolveScopedIsoWeek, type UgeplanSectionInput, };
export interface UgeplanDocLike {
    id: string;
    childName: string;
    weekKey: "denne_uge" | "naeste_uge";
    isoWeek: string;
    provider: string;
    plainText: string;
    sections: UgeplanSectionInput[];
}
export interface UgeplanSignalSink {
    themeWeeks: Array<{
        child?: string;
        isoWeek: string;
    }>;
    offDates: Array<{
        child?: string;
        date: string;
    }>;
    excursionDates: Array<{
        child?: string;
        date: string;
    }>;
    cancelledRules: NonNullable<TimetableFallbackOptions["cancelledRules"]>;
}
/** Scans Danish ugeplan/intro/message prose for theme weeks, trips, days off, and cancellations. */
export declare function collectSkemaTextSignals(params: {
    text: string;
    child?: string;
    anchorToday: string;
    weekStartIso: string;
    baseIsoWeek: string;
    allowNextShift: boolean;
    isIntro?: boolean;
}, sink: UgeplanSignalSink): void;
/** Collects signals from ugeplan docs (intro + daily) into `sink` and returns grouped docs. */
export declare function collectDocSignalsIntoSink<T extends UgeplanDocLike>(docs: T[], fallbackAnchor: string, sink: UgeplanSignalSink): Map<string, T[]>;
/** Drops lower-priority ugeplan gear reminders contradicted by higher-priority cancellations, holidays, or days off. */
export declare function suppressLowerPriorityUgeGear(actions: ExtractedAction[], actionSourceMap: Record<string, string>, todayIso: string, offDates?: Array<{
    child?: string;
    date: string;
}>): ExtractedAction[];
/** Returns true when a fixed-schedule PE day should NOT emit a silent cancellation alert. */
export declare function shouldSkipSilentPeDate(params: {
    child: string | undefined;
    date: string;
    isoWeek: string;
    filteredExtracted: ExtractedAction[];
    sink: UgeplanSignalSink;
}): boolean;
/**
 * Folds away childless shared-post/message duplicates (`child: ""` / undefined)
 * when a child-specific item already exists with the same `(date, normalized title)`,
 * preserving childless items that have no matching child-specific item.
 */
export declare function foldChildlessSharedDuplicates(items: ExtractedAction[]): ExtractedAction[];
