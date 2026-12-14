import type { ExtractedAction } from "./types.ts";
export { withTruncatedDeadlineHint } from "./flyer-helpers.ts";
export { stripAulaCommentHeaders } from "./governance-and-ocr-guards.ts";
export declare function isBringContinuation(segment: string, prevSegment: string): boolean;
export declare function isDeadlineContinuation(segment: string, prevSegment: string): boolean;
export declare function mondayOfDateIso(iso: string): string | undefined;
/** Strips stale "I dag får jeres børn en invitation/seddel med hjem…" handover openers. */
export declare function stripStaleHandoverPrefix(raw: string): string;
/** Resolves a clean subject-derived title when stripping a handover prefix leaves only a bare date or empty line. */
export declare function resolveStaleHandoverSubjectFallback(subjectHint: string | undefined, skipHintRe: RegExp): string | null;
/** Anchors stale relative "i dag"/"i morgen" segments (without future dates) to `publishedDateIso`. */
export declare function resolveStaleRelativeTodayAnchor(seg: string, explicitDates: string[], options: {
    isStalePublishedDoc: boolean;
    publishedDateIso?: string;
    today: string;
}): string | null;
/** Advances segment date inheritance while keeping stale relative-"i dag" segments anchored to `publishedDateIso`. */
export declare function advanceSegmentDateState(params: {
    seg: string;
    explicitDates: string[];
    anchorToday: string;
    anchorWeekStart: string | undefined;
    rollForwardToday: string | undefined;
    isStalePublishedDoc: boolean;
    publishedDateIso: string | undefined;
    today: string;
    inheritedDate: string | null;
}): {
    staleTodayAnchor: string | null;
    inheritedDate: string | null;
    sawDate: boolean;
};
/** Resolves the inherited section date for a segment, prioritizing leading day headers and non-deadline dates over embedded deadline dates. */
export declare function resolveSegmentInheritedDate(seg: string, explicitDates: string[], anchorToday: string, anchorWeekStart: string | undefined, rollForwardToday: string | undefined, nonDeadlineDates?: string[], recurringRefToday?: string): string | null;
/** Picks the event date for a segment, preferring explicit post-colon event dates over a leading row date prefix. */
export declare function pickNonDeadlineSegmentDate(seg: string, explicitDates: string[], deadline: string | null, anchorToday: string): string | null;
/** True when a non-photo message/post is a single cohesive birthday invitation (<= 1 event date, no past recap or separate school topics). */
export declare function isCohesiveBirthdayDocument(text: string, anchorToday: string): boolean;
/** Merges bring, deadline, and birthday sign-off continuation segments onto their preceding block. */
export declare function mergeBlockContinuations(blocks: string[], includeBirthdaySignOff?: boolean): string[];
/** Filters bare undated title echoes when `bodyText` is solely a recap, no-news intro, or undated anticipation. */
export declare function filterRecapTitleEchoes(actions: ExtractedAction[], bodyText: string, title: string): ExtractedAction[];
