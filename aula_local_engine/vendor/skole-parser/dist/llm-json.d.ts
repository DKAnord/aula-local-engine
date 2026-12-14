import type { RawLlmItem } from "./types.ts";
export interface ParsedLlmOutput {
    ocrText: string | null;
    items: RawLlmItem[];
    parseError?: string;
}
/** Escape unescaped newlines, tabs, and control chars inside JSON string literals. */
export declare function escapeRawControlCharsInJsonStrings(input: string): string;
export declare function parseLlmResponse(raw: string): ParsedLlmOutput;
