/** Resolves published-date anchoring and weekday roll-forward context for a document. */
export declare function resolveDocAnchorContext(params: {
    today: string;
    publishedDateIso?: string;
    weekStartIso?: string;
    source?: string;
    respectPhotoPublishedDate?: boolean;
}): {
    anchorToday: string;
    isStalePublishedDoc: boolean;
    isStaleAnchor: boolean;
    anchorWeekStart: string | undefined;
    rollForwardToday: string | undefined;
};
/** Extracts a single unambiguous non-deadline explicit event date from `subjectHint`. */
export declare function extractSingleSubjectEventDate(subjectHint: string | undefined, anchorTodayIso: string): string | null;
/** Snaps an LLM-hallucinated future year (>270d ahead without year in source) to the active school year. */
export declare function snapHallucinatedYear(iso: string | null, contextText: string, todayIso: string): string | null;
export declare function groundDate(emittedDate: string | null | undefined, dateText: string | null | undefined, itemContextText: string, todayIso: string, weekStartIso?: string, recurringRefToday?: string): string | null;
