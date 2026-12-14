export declare const COZY_NOISE_RE: RegExp;
export declare const UNIT_PRICE_LINE_RE: RegExp;
export declare const UNIT_PRICE_OVERRIDE_RE: RegExp;
export declare const OPTIONAL_FLYER_RE: RegExp;
export declare const BLANK_FORM_OCR_RE: RegExp;
export declare const PAST_LOOKBACK_RE: RegExp;
/** True when text reports a completed event as `overstået` / typo `ovetstået` (excluding future conditionals). */
export declare function isPastEventOverstaaetRecap(text: string): boolean;
/** True when text is a past-tense/completed-event recap with no hard future action cue. */
export declare function isPastRecapNoise(text: string): boolean;
export declare const CONCRETE_PREP_OR_LOGISTICS_GUARD_RE: RegExp;
/** True when text is a conversational no-news intro lacking concrete action, deadline, or event cues. */
export declare function isConversationalNoNewsIntro(text: string, hasConcreteCue?: boolean): boolean;
/** Suppresses pure undated anticipation openers lacking date, time, bring, payment, or RSVP/deadline cues. */
export declare function isUndatedCozyAnticipationNoise(text: string, meta?: {
    date?: string | null;
    deadline?: string | null;
    timePlace?: string | null;
    rsvpPhone?: string | null;
    mobilePayBox?: string | null;
    amountDkk?: number | null;
    url?: string | null;
}): boolean;
/** Strips gift-exchange price caps (e.g. "gave på maks 20 kr til pakkeleg") when not tied to a payment demand. */
export declare function stripGiftBudgetCaps(text: string): string;
/** Filters pure substitute-teacher staffing FYIs that carry no concrete parent action or time change. */
export declare function isPureVikarStaffingNoise(text: string, hasActionCue: boolean, hasHardDeadline: boolean): boolean;
/** True when `klassekasse`/`indsamling` appears only as café/cake-sale proceeds without an explicit parent payment demand. */
export declare function isProceedsToClassFundOnly(text: string): boolean;
/** Strips `klassekasse*`/`indsamling*` tokens when evaluating non-fund action cues. */
export declare function stripClassFundWords(text: string): string;
/** True when a multi-line photo intro is an explicit past recap, cozy greeting, or no-news lead rather than a flyer title. */
export declare function isWarmRecapLeadNoise(text: string): boolean;
