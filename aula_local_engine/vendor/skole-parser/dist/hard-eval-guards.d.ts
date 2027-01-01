/** Masks non-closure adjective uses of `lukket` (e.g. `en lukket plastbøtte`) before closure matching. */
export declare function stripNonClosureLukket(text: string): string;
/** True when text expresses door lock, catering transition, or home-lunch trip replacement. */
export declare function hasExtraScheduleOrCateringChange(text: string): boolean;
/** True when text requests filling/submitting a slip, form, or module with an explicit deadline. */
export declare function hasExtraExplicitRsvpFormCue(text: string): boolean;
/** True when text carries birthday invitation cues (age-year invitation or gift wish). */
export declare function hasExtraBirthdayCue(text: string): boolean;
/** True when text matches general V2/group excursion cues not covered by base action cues. */
export declare function hasExtraExcursionClassificationCue(text: string): boolean;
/** Filters bare email `Emne:` echoes, clock-only pickup echo lines, external club free-trial flyers, and undated RSVP poster headings. */
export declare function isExtraHardEvalNoise(trimmed: string, meta?: {
    date?: string | null;
    deadline?: string | null;
}): boolean;
/** Pattern matching explicit parent-directed consent requests while excluding municipal collection and third-person guides. */
export declare const EXPLICIT_CONSENT_REQUEST_SOURCE: string;
/** True when text explicitly asks parents to register, give, sign, or approve consent (`samtykke`). */
export declare function hasExplicitConsentRequest(text: string): boolean;
/** Filters generic helpdesk/support contact invitations ("Har du spørgsmål, er du velkommen til at kontakte os..."). */
export declare function isSupportContactBoilerplateNoise(text: string): boolean;
