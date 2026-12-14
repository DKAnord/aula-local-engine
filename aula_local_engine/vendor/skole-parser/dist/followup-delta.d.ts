import type { ExtractedAction } from "./types.ts";
export interface FollowupDeltaAnalysis {
    hasSubstantiveNewInfo: boolean;
    reason: "change" | "time_place_conflict" | "new_packing" | "new_payment" | "tighter_deadline" | null;
}
/** Extracts normalized Danish school-event domain tokens for topic alignment/guardrails. */
export declare function extractDomainSet(text: string): Set<string>;
/** True when two string sets share at least one element. */
export declare function setsOverlap(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean;
/** True when two actions anchor on disjoint named domains (e.g. skole-hjem vs julehygge). */
export declare function hasConflictingDomain(primary: ExtractedAction, reminder: ExtractedAction): boolean;
/** True for `aendring` cards carrying explicit cancellation, closure, or reschedule cues. */
export declare function isDisruptiveChangeAction(action: ExtractedAction): boolean;
/** True when an extracted item reads as an RSVP/follow-up nudge rather than a new change/trip. */
export declare function isFollowupReminderAction(action: ExtractedAction): boolean;
/** Compares a follow-up reminder against a primary event card to detect any new details. */
export declare function analyzeFollowupDelta(reminder: ExtractedAction, primary: ExtractedAction): FollowupDeltaAnalysis;
