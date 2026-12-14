import { splitSentencesPreservingDanish } from "./flyer-helpers.ts";
import { extractTimePlace } from "./ocr-clean.ts";
export { extractTimePlace, splitSentencesPreservingDanish };
export declare function groupCohesiveBlocks(paragraph: string, isPhoto: boolean, todayIso?: string): string[];
export declare function formatTitleWithSubjectHint(subjectHint: string | undefined, seg: string, deadlineIso: string | null): string | null;
/** Snaps a long normalized string at a word or `·` boundary without dangling words or split time ranges. */
export declare function snapTruncatedPrefix(clean: string, maxLen: number, minHeadLen?: number): string;
/** Shortens an action title at word boundaries without dangling prepositions or hyphens. */
export declare function truncateActionTitle(raw: string, maxLen?: number): string;
export declare function buildTitleFromSegment(segment: string, type: string, subjectHint?: string): string;
export declare function extractRsvpPaySnippet(segment: string): string | null;
