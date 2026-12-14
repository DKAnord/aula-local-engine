import type { ExtractedAction, HeuristicOptions } from "./types.ts";
/**
 * Deterministic offline Danish extraction for weekly letters, Aula posts,
 * messages, and OCR text — mirrors Prompt v2.1 normalization with 0 network calls.
 */
export declare function extractHeuristicActions(rawText: string, options: HeuristicOptions): ExtractedAction[];
/**
 * Classifies an Aula inbox thread or post into actionable vs "Ingen handling",
 * also detecting informational weekly lunch menus.
 */
export declare function triageMessageOrPost(params: {
    title: string;
    bodyText: string;
    today: string;
    child?: string;
    source?: "post" | "prose";
    weekStartIso?: string;
    publishedDateIso?: string;
}): {
    actionable: boolean;
    takeaway: string;
    isMenu: boolean;
    actions: ExtractedAction[];
};
