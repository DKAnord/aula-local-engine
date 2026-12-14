import type { ExtractedAction } from "./types.ts";
export declare function generateIcs(actions: ExtractedAction[], options?: {
    calendarName?: string;
    dtstampIso?: string;
}): string;
