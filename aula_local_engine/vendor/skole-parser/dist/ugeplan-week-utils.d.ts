export interface UgeplanSectionInput {
    heading: string;
    body: string;
}
export declare const GENERELT_HEADING_RE: RegExp;
export declare const DAY_HEADER_LINE_RE: RegExp;
/** Returns the UTC Monday (`YYYY-MM-DD`) of a valid ISO week, returning `null` for non-existent weeks (e.g. `2027-W53`). */
export declare function getMondayOfIsoWeekUtc(isoWeek: string): string | null;
/** Resolves `"uge N"` / `"næste uge"` references relative to `baseIsoWeek`, supporting 53-week ISO years and Dec→Jan rollovers. */
export declare function resolveScopedIsoWeek(seg: string, baseIsoWeek: string, allowNextShift: boolean): string;
/** Splits ugeplan sections into weekly intro bodies ("Generelt om ugen") and daily content. */
export declare function partitionUgeplanSections(sections: UgeplanSectionInput[], plainText: string): {
    introBodies: string[];
    dailySections: UgeplanSectionInput[];
    allMeaningfulText: string;
};
/** True when one or more weekly plan docs cover >=2 days with substantive daily content. */
export declare function hasSubstantiveDailyContent(docs: Array<{
    isoWeek: string;
    provider?: string;
    plainText: string;
    sections: UgeplanSectionInput[];
}>): boolean;
export declare const LEADING_HEADING_DATE_RE: RegExp;
/** Resolves single dates, date ranges, weekday lists, or week spans from a Danish day-off sentence. */
export declare function resolveDayOffDatesForSegment(params: {
    seg: string;
    anchorToday: string;
    weekStartIso: string;
    baseIsoWeek: string;
    targetWeek: string;
    allowNextShift: boolean;
    activeDay: string | null;
}): string[];
