/** Extracts an 8-digit Danish phone number only when an SMS/phone/RSVP cue appears nearby. */
export declare function extractDanishPhone(text: string): string | null;
/** Verifies an 8-digit RSVP phone number and phone/SMS/RSVP cue both appear in `sourceText`. */
export declare function isGroundedRsvpPhoneInSource(phone: string, sourceText: string): boolean;
/** Verifies DKK amount digits (plain, Danish thousand-grouped `1.250`, or decimal) appear in `sourceText`. */
export declare function isGroundedAmountInSource(amount: number, sourceText: string): boolean;
/** Verifies a MobilePay box code or its digit sequence appears in `sourceText`. */
export declare function isGroundedMobilePayInSource(box: string, sourceText: string): boolean;
/** Extracts a 4-8 character alphanumeric MobilePay box number containing at least one digit, preferring later/corrected codes. */
export declare function extractMobilePayBox(text: string): string | null;
