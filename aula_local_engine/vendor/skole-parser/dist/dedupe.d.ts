import { type DedupeActionsOptions } from "./followup-reconcile.ts";
import type { ExtractedAction } from "./types.ts";
export type { DedupeActionsOptions };
export declare function buildSmsRsvpHref(phone: string | null, title: string, date: string | null): string | null;
export declare function mergePhotoEventAndRsvp(items: ExtractedAction[]): ExtractedAction[];
/** Merges same-document birthday invitation and standalone SMS/SU RSVP deadline onto a single `foedselsdag` action. */
export declare function mergeSameDocBirthdayAndRsvp(items: ExtractedAction[]): ExtractedAction[];
export declare function dedupeActions(items: ExtractedAction[], todayIso?: string, options?: DedupeActionsOptions): ExtractedAction[];
export declare function buildTomorrowSummary(actions: ExtractedAction[], todayIso: string): string;
