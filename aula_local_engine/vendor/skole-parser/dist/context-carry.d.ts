/** True when a segment is a short contextless imperative (e.g. "HUSK at skrive jer på.") lacking its own event topic. */
export declare function isShortContextlessImperative(seg: string): boolean;
/** Extracts a concise event/topic noun phrase (e.g. "fælles morgenmad") from a preceding sentence. */
export declare function extractPrecedingTopicNoun(prevSeg: string): string | null;
/** Prefixes a short contextless imperative with the preceding sentence's topic noun so titles stay self-explanatory. */
export declare function carryShortImperativeTopic(seg: string, prevSeg: string | undefined): string | null;
