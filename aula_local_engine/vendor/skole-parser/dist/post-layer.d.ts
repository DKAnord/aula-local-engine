import { extractDanishPhone, extractMobilePayBox } from "./contact-extractors.ts";
import { classifyItemType, LEAD_DAYS_BY_TYPE } from "./item-classifier.ts";
import { extractAmountDkk, extractUrl } from "./noise-filters.ts";
export { classifyItemType, extractAmountDkk, extractDanishPhone, extractMobilePayBox, extractUrl, LEAD_DAYS_BY_TYPE, };
import type { CalendarEntry, ExtractedAction, NormalizeOptions, RawLlmItem } from "./types.ts";
export declare function calendarEntryToAction(entry: CalendarEntry): ExtractedAction;
/** Normalizes a single raw LLM item and enforces optional `sourceText` grounding. */
export declare function normalizeExtractedItem(item: RawLlmItem, options: NormalizeOptions, context: {
    singleItem: boolean;
    fallbackOcrText: string | null;
    sourceText: string | null;
}): ExtractedAction | null;
export declare function normalizeLlmOutput(rawResponse: string, options: NormalizeOptions): {
    actions: ExtractedAction[];
    ocrText: string | null;
    parseError?: string;
};
