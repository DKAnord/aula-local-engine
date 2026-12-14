import { analyzeFollowupDelta, type FollowupDeltaAnalysis, isDisruptiveChangeAction, isFollowupReminderAction } from "./followup-delta.ts";
import type { ExtractedAction } from "./types.ts";
export { analyzeFollowupDelta, type FollowupDeltaAnalysis, isDisruptiveChangeAction, isFollowupReminderAction, };
export interface DedupeActionsOptions {
    actionSourceMap?: Record<string, string>;
    sourceContextByKey?: Record<string, string>;
}
/** Folds pure follow-up reminders onto primary event cards while preserving any delta info. */
export declare function reconcileFollowupReminders(items: ExtractedAction[], buildSmsHref: (phone: string | null, title: string, date: string | null) => string | null, options?: DedupeActionsOptions): ExtractedAction[];
