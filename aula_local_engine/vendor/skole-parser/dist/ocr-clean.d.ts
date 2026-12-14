import { extractPlaceFromText, isAllCapsHeading, normalizePosterCase } from "./ocr-place-time.ts";
export { extractPlaceFromText, isAllCapsHeading, normalizePosterCase };
/** Validates bare dot-separated HH.MM-HH.MM clock ranges while rejecting date ranges like d. 4.12-6.12. */
export declare function isPlausibleDotTimeRange(h1Raw: string, m1Raw: string, h2Raw: string, m2Raw: string, before: string, after: string): boolean;
/** Normalizes OCR line-wrap hyphenation, stray pipe/bullet artifacts, and O/l digit confusions in Danish times/dates. */
export declare function normalizeOcrText(raw: string): string;
/** Finds a valid clock time or dot-separated time range (excluding date ranges like d. 4.12-6.12). */
export declare function findTimeExpression(text: string): string | null;
/** Extracts combined time + venue/street expression from prose or OCR blocks. */
export declare function extractTimePlace(text: string): string | null;
/** Drops LLM time_place values that are purely payment, deadline, RSVP, or date phrases. */
export declare function sanitizeLlmTimePlace(raw: string | null, hasExplicitDate: boolean): string | null;
