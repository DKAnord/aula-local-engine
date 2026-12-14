export type ColumnSplit = [number, number, string, string, boolean];
/** Strips top-of-letter publication/masthead date lines when followed by later body dates. */
export declare function stripTopLetterheadDateLines(lines: string[]): string[];
/** Finds an aligned `2+`-space column split matching an established 2-column block's right edge. */
export declare function findAlignedFallbackSplit(ln: string, minR: number, maxR: number, [tailRe, keyRe, slotRe, leadRe]: RegExp[]): ColumnSplit | null;
/** Bridges internal blank lines inside a 2-column block when either column or a later split continues. */
export declare function shouldContinueAcrossBlank(ls: string[], idx: number, gH: number, minR: number, hasSplit: (s: string) => boolean, isDay: (s: string) => boolean): boolean;
/** True when a 2-column block is actually a 1-row-per-record key/value table (e.g. Ugedag -> Aktivitet). */
export declare function isSingleRowKeyValueTable(left: string[], right: string[], res: RegExp[]): boolean;
/** True when a short verbless callout heading immediately precedes its body sentence in the same paragraph. */
export declare function isCalloutTitleBeforeBody(prev: string, ln: string, blocked: boolean): boolean;
/** Returns true for bare, undated, verbless PDF section/document headings lacking concrete action anchors. */
export declare function isBareSectionHeadingNoise(s: string): boolean;
/** Reconstructs 2-column weekly timetables whose multi-space gaps were collapsed before `decolumnizePdfLayout`. */
export declare function decolumnizeCollapsedWeeklyTable(lines: string[], startIdx: number, isOpen: (s: string) => boolean, isSlot: (s: string) => boolean): {
    endIdx: number;
    left: string[];
    right: string[];
} | null;
