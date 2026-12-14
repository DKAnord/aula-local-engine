import type { ExtractedAction } from "./types.ts";
/** Returns true when `sourceText` contains any actionable payment or price cue (excluding proceeds-only klassekasse). */
export declare function hasPaymentCueInSource(sourceText: string): boolean;
/** Verifies extracted LLM action fields against `sourceText` and drops ungrounded hallucinations. */
export declare function groundExtractedActionWithSource(action: ExtractedAction, sourceText: string, todayIso: string): ExtractedAction | null;
