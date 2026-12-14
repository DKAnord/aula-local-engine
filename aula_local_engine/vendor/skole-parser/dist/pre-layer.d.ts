import type { CalendarEntry, PreprocessResult, TextChunk } from "./types.ts";
/** Deterministic 16-hex-char hash over whitespace-normalized text (runtime-agnostic). */
export declare function hashContent(input: string): string;
export declare function extractStructuredCalendar(rawText: string, todayIso: string, child?: string, options?: {
    maxLookaheadDays?: number;
}): {
    entries: CalendarEntry[];
    remainingText: string;
};
export declare function stripTimetableBoilerplate(rawText: string): string;
export declare function stripPublishedMetadata(rawText: string): {
    body: string;
    publishedDate?: string;
};
export declare function prepareTextChunks(rawText: string, options: {
    today: string;
    child?: string;
    label?: string;
    kind?: "prose" | "post";
    maxChunkChars?: number;
}): PreprocessResult;
/** Packs action-bearing lines (plus preceding date cues and active day headers) into compact LLM budgets. */
export declare function selectActionDenseInput(chunks: TextChunk[], maxChars: number): string;
