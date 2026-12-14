import type { ExtractedAction } from "./types.ts";
/** True when two `betaling` actions represent an initial payment and a correction/update comment for the same topic. */
export declare function isPaymentCorrectionPair(existing: ExtractedAction, item: ExtractedAction): boolean;
/** Merges an initial `betaling` action with a correction comment, letting non-question corrections supersede. */
export declare function mergePaymentCorrectionPair(existing: ExtractedAction, item: ExtractedAction, buildSmsHref: (phone: string | null, title: string, date: string | null) => string | null): ExtractedAction;
/** Drops duplicate comment/update meta-cards, cancelled same-topic trips, and binds packing reminders onto a single dated excursion. */
export declare function reconcileThreadActions(items: ExtractedAction[], todayIso?: string): ExtractedAction[];
