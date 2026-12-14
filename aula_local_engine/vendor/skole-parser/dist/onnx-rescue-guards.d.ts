import type { ExtractedAction, ItemType } from "./types.ts";
/** Filters out-of-office, personal vacation, and auto-reply messages so ONNX rescue never emits false `svarfrist` items. */
export declare function isVacationOrAutoReplyNoise(text: string): boolean;
/** True when a rescue segment is already covered by an existing extracted action. */
export declare function isCoveredByExisting(seg: string, existingActions: ExtractedAction[]): boolean;
/** Collects dates with an active `aendring` cancellation (excluding food-only closures and rescheduled target dates). */
export declare function collectCancelledActionDates(existingActions: ExtractedAction[], targetChild?: string): Set<string>;
/** True when a trip/pack rescue candidate falls on a date that already has a cancellation. */
export declare function isTripOrPackBlockedByCancellation(candidateDate: string | null, candidateType: ItemType, cancelledDates: ReadonlySet<string>): boolean;
/** Maps a non-noise ONNX gate label + segment into a parser `ItemType`. */
export declare function mapOnnxLabelToItemType(label: "stoej" | "pakke" | "opgave" | "aendring", seg: string): ItemType;
