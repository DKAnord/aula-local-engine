import { ACTION_CUE_RE, HARD_DEADLINE_RE, MENU_DOC_RE, MENU_SHOP_ONLY_RE, PHOTO_EVENT_CUE_RE, ROUTINE_HOMEWORK_RE, TOPIC_SPLIT_RE } from "./action-cues.ts";
import { DEFAULT_CALENDAR_LOOKAHEAD_DAYS, IN_SCHOOL_VISITOR_RE, isActionableCalendarEntry, isSaveTheDateMereInfo, isWithinCalendarHorizon } from "./calendar-noise.ts";
import { isBarePhotoHeaderAction, isBarePhotoHeaderLine } from "./governance-and-ocr-guards.ts";
import { BLANK_FORM_OCR_RE, COZY_NOISE_RE, isProceedsToClassFundOnly, isWarmRecapLeadNoise, OPTIONAL_FLYER_RE, UNIT_PRICE_LINE_RE } from "./noise-recap-guards.ts";
import { isStandingPolicyRule } from "./standing-rule-guard.ts";
export { ACTION_CUE_RE, BLANK_FORM_OCR_RE, COZY_NOISE_RE, DEFAULT_CALENDAR_LOOKAHEAD_DAYS, HARD_DEADLINE_RE, IN_SCHOOL_VISITOR_RE, isActionableCalendarEntry, isBarePhotoHeaderAction, isBarePhotoHeaderLine, isProceedsToClassFundOnly, isSaveTheDateMereInfo, isStandingPolicyRule, isWarmRecapLeadNoise, isWithinCalendarHorizon, MENU_DOC_RE, MENU_SHOP_ONLY_RE, OPTIONAL_FLYER_RE, PHOTO_EVENT_CUE_RE, ROUTINE_HOMEWORK_RE, TOPIC_SPLIT_RE, UNIT_PRICE_LINE_RE, };
/** Shared noise guard for ONNX rescue candidates before scoring and before emission. */
export declare function isOnnxCandidateNoise(segment: string, meta?: {
    date?: string | null;
    deadline?: string | null;
    timePlace?: string | null;
    skipShortCheck?: boolean;
}): boolean;
/** Filters conversational chatter, in-school visitor FYIs, canteen prices, external flyers, and blank forms. */
export declare function isNoiseSegment(segment: string, context?: {
    hasInheritedDate?: boolean;
}): boolean;
/** Identifies third-party external community bulletin posts ("Information udefra" / external offers). */
export declare function isExternalFlyerGroups(groups: string[]): boolean;
/** True when `text` retains a concrete non-fund action or excursion cue after stripping proceeds-only fund mentions. */
export declare function hasNonFundActionCue(text: string): boolean;
/** Rejects LLM-emitted no-action sentinels, routine menus/homework/classwork, bare subjects, visitor FYIs, flyers, and recaps. */
export declare function isLlmNoiseAction(action: {
    title: string;
    quote: string;
    type: string;
    deadline: string | null;
    date?: string | null;
    timePlace?: string | null;
}): boolean;
/** Extracts monetary amount in DKK from Danish payment text. */
export declare function extractAmountDkk(text: string): number | null;
/** Extracts an http(s) or bare .dk URL from Danish school messages/slips. */
export declare function extractUrl(text: string): string | null;
