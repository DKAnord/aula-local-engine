import type { RawLlmItem } from "./types.ts";
export declare const INVITATION_FLYER_CUE_RE: RegExp;
export declare const LEADING_DECORATIVE_EMOJI_RE: RegExp;
/** Strips leading decorative emojis and boilerplate invitation openers when normalizing titles. */
export declare function stripLeadingEmojiAndInviteBoilerplate(raw: string): string;
/** Extracts a birthday sender name from sign-off lines (`Mange hilsner Kasper` / `Fra Kasper`). */
export declare function extractBirthdaySender(segment: string): string | undefined;
/** Extracts a clean `Medbring: ...` title from single-line ALL-CAPS poster OCR banners. */
export declare function extractAllCapsPosterMedbringTitle(segment: string, snapTitle: (raw: string, maxLen?: number) => string): string | null;
/** Joins soft OCR line wraps inside invitation headlines and sentences while keeping field/date breaks intact. */
export declare function joinSoftPosterLineWraps(text: string): string;
/** Builds a clean human event title (plus concise bring hint when present) for invitation/poster blocks. */
export declare function buildInvitationPosterTitle(segment: string, snapTitle: (raw: string, maxLen?: number) => string): string | null;
/** Drops undated, dataless items that merely echo the subject/title line when stronger items exist. */
export declare function filterSubjectHintEchoItems(items: RawLlmItem[], subjectHint?: string): RawLlmItem[];
