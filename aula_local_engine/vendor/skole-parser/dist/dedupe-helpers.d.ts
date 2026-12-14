import type { ExtractedAction } from "./types.ts";
export declare function stemDanishWord(word: string): string;
export declare function extractStemsFromText(raw: string): Set<string>;
export declare function actionsMatchTopic(a: ExtractedAction, b: ExtractedAction): boolean;
export declare function isUndatedAction(action: ExtractedAction): boolean;
export declare function splitChildTokens(val: string | undefined): string[];
export declare function datedCoversUndatedChild(datedChild: string | undefined, undatedChild: string | undefined): boolean;
export declare function isNoisyOcrDumpQuote(quote: string): boolean;
export declare function pickPreferredQuote(winnerQuote: string, loserQuote: string): string;
export declare function richnessScore(a: ExtractedAction): number;
/** True for undated generic invitation prose lacking concrete logistics, RSVP, payment, or bring cues. */
export declare function isGenericUndatedInviteAction(action: ExtractedAction): boolean;
/** True when `candidate` is a richer dated, RSVP, payment, or logistics-bearing action than a generic invite. */
export declare function isRicherThanGenericInvite(candidate: ExtractedAction): boolean;
/** True when generic invitation prose refers to the same event as a richer actionable/RSVP card. */
export declare function inviteMatchesRicherEvent(invite: ExtractedAction, richer: ExtractedAction): boolean;
export declare function isUnanchoredWeekend(action: ExtractedAction): boolean;
