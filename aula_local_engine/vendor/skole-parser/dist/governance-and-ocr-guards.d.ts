import type { ExtractedAction } from "./types.ts";
export declare const KL_OR_PHONE_OR_URL_RE: RegExp;
export declare const ATTACHMENT_CHIP_LINE_RE: RegExp;
/** Returns true for bare document/menu/schedule header lines without actionable detail. */
export declare function isBarePhotoHeaderLine(line: string): boolean;
/** Rejects bare header-only items (e.g. "Ugemenu" / "Madplan") lacking actionable detail. */
export declare function isBarePhotoHeaderAction(action: {
    title: string;
    quote: string;
    deadline?: string | null;
    timePlace?: string | null;
    rsvpPhone?: string | null;
    mobilePayBox?: string | null;
    amountDkk?: number | null;
    url?: string | null;
}): boolean;
/** Filters institutional budget discussions, large accounting sums (>=10k), and board/tilsyn minutes. */
export declare function isInstitutionalBudgetOrGovernanceNoise(text: string): boolean;
/** Filters informational canteen menu dish prices ("Boller i karry (25 kr.)", "Pris pr. portion: 28 kr."). */
export declare function isCanteenMenuPriceNoise(text: string): boolean;
/** Filters undated optional parent help offers lacking explicit date, deadline, or payment demand. */
export declare function isUndatedOptionalVolunteerNoise(text: string): boolean;
/** Filters bare OCR contact/phone lines (e.g. `Direkte tlf. 123 45678`). */
export declare function isBareContactLine(text: string): boolean;
/** Strips bare OCR header/chrome lines while preserving lines immediately after labeled location headers. */
export declare function stripBarePhotoHeaderLines(para: string): string;
/** Strips Aula thread comment attribution and timestamp headers (`Kommentar: Lærer ... - DD/MM kl. HH:MM:`) so post timestamps never pose as event dates or times. */
export declare function stripAulaCommentHeaders(text: string): string;
/** True when a heuristic action has a hard payment, contact, URL, deadline, consent request, dated school event/sign-up, hand-in, special bring-day, or cinema excursion anchor immune to ONNX noise suppression. */
export declare function isHardAnchoredOnnxAction(action: ExtractedAction): boolean;
/** Filters undated curriculum announcements (`Kommende fagdag skal vi have dansk`) and undated bare pickup lines (`Afhente julesmåkage dej`). */
export declare function isUndatedCurriculumOrPickupNoise(text: string, meta?: {
    date?: string | null;
    deadline?: string | null;
    timePlace?: string | null;
}): boolean;
/** Rejects short/garbled photo OCR fragments lacking any actionable cue or minimum readable prose. */
export declare function isUsablePhotoOcrText(rawText: string): boolean;
