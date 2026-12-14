import { extractNonDeadlineEventDates } from "./flyer-rsvp-reconcile.ts";
export { buildInvitationPosterTitle, extractAllCapsPosterMedbringTitle, extractBirthdaySender, INVITATION_FLYER_CUE_RE, joinSoftPosterLineWraps, LEADING_DECORATIVE_EMOJI_RE, stripLeadingEmojiAndInviteBoilerplate, } from "./flyer-poster-title.ts";
export { extractNonDeadlineEventDates };
export declare const SIGN_OFF_PARA_RE: RegExp;
export declare const PAY_TOPIC_CONTEXT_RE: RegExp;
/** Returns true when a photo slip is a single cohesive invitation/poster (<= 1 event date, no klassekasse or payment+pack split). */
export declare function isSingleCohesiveInvitationFlyer(text: string, todayIso?: string): boolean;
/** True when a payment follow-up belongs with the preceding collection/payment topic without conflicting targets. */
export declare function isPaymentTopicFollowUp(topicText: string, followUpText: string): boolean;
/** Merges adjacent prose sentences when a collection/payment topic is immediately followed by its payment details. */
export declare function mergeProsePaymentSentences(sentences: string[]): string[];
/** Folds bare packing-list colon headers into their following bullet items to prevent bare colon-header FPs. */
export declare function foldPackingColonHeaderLines(lines: string[], todayIso?: string): string[];
/** Coalesces trailing sign-offs, slot lists, packing bullets, payment topics, and excursion times onto parents. */
export declare function coalesceParagraphs(rawParas: string[], isPhoto: boolean): string[];
/** Splits prose into Danish sentences while joining soft line wraps and preserving abbreviations like d., kl., s.u., kr. */
export declare function splitSentencesPreservingDanish(text: string): string[];
/** Returns true when a photo line is a direct follow-up (deadline, purpose, negated packing, payment detail, or short bring item). */
export declare function isPhotoBlockFollowUp(cleanLine: string, curJoined: string, curEventDates: string[], lineEventDates: string[]): boolean;
/** Returns true when a payment block should split before a secondary bring/pack or event line. */
export declare function isPaymentPackSplitLine(cleanLine: string, current: string[], hasPhotoEventCue: boolean): boolean;
/** Preserves an explicit `D/M` deadline hint in `rsvp_or_pay` when `quote` truncation cuts past an explicit deadline date. */
export declare function withTruncatedDeadlineHint(rsvpOrPay: string | null, quote: string, deadlineIso: string | null, anchorToday: string): string | null;
