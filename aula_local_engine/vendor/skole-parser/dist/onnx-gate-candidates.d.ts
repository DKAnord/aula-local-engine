import { isVacationOrAutoReplyNoise } from "./onnx-rescue-guards.ts";
import type { ExtractedAction, HeuristicOptions } from "./types.ts";
export { isVacationOrAutoReplyNoise };
export type OnnxGateLabel = "stoej" | "pakke" | "opgave" | "aendring";
export type OnnxGateProbs = Record<OnnxGateLabel, number>;
export interface OnnxGateScore {
    label: OnnxGateLabel;
    confidence: number;
    probs: OnnxGateProbs;
}
export interface OnnxRescueCandidate {
    segment: string;
    inheritedDate: string | null;
    inheritedTimeRange?: string | null;
    subjectHint?: string;
}
export interface OnnxGateThresholds {
    noiseThreshold?: number;
    rescueThreshold?: number;
}
/** Extracts uncaptured Danish prose/post segments as candidates for CPU ONNX recall rescue. */
export declare function extractOnnxRescueCandidates(rawText: string, options: HeuristicOptions, existingActions: ExtractedAction[]): OnnxRescueCandidate[];
/** Applies ONNX CPU gate scores for precision shielding and recall rescue over heuristic actions. */
export declare function applyOnnxGateToActions(params: {
    heuristicActions: ExtractedAction[];
    heuristicGateScores: Array<OnnxGateScore | null | undefined>;
    rescueCandidates?: OnnxRescueCandidate[];
    rescueGateScores?: Array<OnnxGateScore | null | undefined>;
    options: HeuristicOptions;
    thresholds?: OnnxGateThresholds;
}): {
    actions: ExtractedAction[];
    suppressedCount: number;
    rescuedCount: number;
};
