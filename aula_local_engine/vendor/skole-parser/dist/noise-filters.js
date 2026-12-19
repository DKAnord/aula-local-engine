import { ACTION_CUE_NON_BDAY_RE, ACTION_CUE_RE, HARD_DEADLINE_RE, hasAssignmentHandinCue, MENU_DOC_RE, MENU_SHOP_ONLY_RE, PHOTO_EVENT_CUE_RE, ROUTINE_HOMEWORK_RE, TOPIC_SPLIT_RE, } from "./action-cues.js";
import { DEFAULT_CALENDAR_LOOKAHEAD_DAYS, HARD_FUTURE_ACTION_RE, IN_SCHOOL_VISITOR_RE, isActionableCalendarEntry, isConditionalReassuranceNoise, isSaveTheDateMereInfo, isWithinCalendarHorizon, } from "./calendar-noise.js";
import { extractExplicitDates } from "./danish-date.js";
import { isParentAckReplyNoise, isParentQuestionNoise, isRoutineHomeworkOnly, stripQuotedTitles, } from "./excursion-guards.js";
import { isBareContactLine, isBarePhotoHeaderAction, isBarePhotoHeaderLine, isCanteenMenuPriceNoise, isInstitutionalBudgetOrGovernanceNoise, isUndatedCurriculumOrPickupNoise, isUndatedOptionalVolunteerNoise, KL_OR_PHONE_OR_URL_RE, } from "./governance-and-ocr-guards.js";
import { isExtraHardEvalNoise, isSupportContactBoilerplateNoise, } from "./hard-eval-guards.js";
import { BLANK_FORM_OCR_RE, COZY_NOISE_RE, isConversationalNoNewsIntro, isPastRecapNoise, isProceedsToClassFundOnly, isPureVikarStaffingNoise, isUndatedCozyAnticipationNoise, isWarmRecapLeadNoise, OPTIONAL_FLYER_RE, stripClassFundWords, stripGiftBudgetCaps, UNIT_PRICE_LINE_RE, UNIT_PRICE_OVERRIDE_RE, } from "./noise-recap-guards.js";
import { normalizeSalutationKerning } from "./ocr-danish-repair.js";
import { isBarePackingSectionHeading, isPackingSubbulletNoise, } from "./pdf-layout-normalize.js";
import { isBioExcursionText, NON_PE_MOVEMENT_RE, PE_UGEPLAN_PRESENCE_RE, } from "./skema-rules.js";
import { isStandingPolicyRule, isUnanchoredTripCancellation, } from "./standing-rule-guard.js";
import { hasThemeDayOrClothingPrepCue } from "./themeday-and-prep-rules.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
export { ACTION_CUE_RE, BLANK_FORM_OCR_RE, COZY_NOISE_RE, DEFAULT_CALENDAR_LOOKAHEAD_DAYS, HARD_DEADLINE_RE, IN_SCHOOL_VISITOR_RE, isActionableCalendarEntry, isBarePhotoHeaderAction, isBarePhotoHeaderLine, isProceedsToClassFundOnly, isSaveTheDateMereInfo, isStandingPolicyRule, isWarmRecapLeadNoise, isWithinCalendarHorizon, MENU_DOC_RE, MENU_SHOP_ONLY_RE, OPTIONAL_FLYER_RE, PHOTO_EVENT_CUE_RE, ROUTINE_HOMEWORK_RE, TOPIC_SPLIT_RE, UNIT_PRICE_LINE_RE, };
const BDAY_DAY_RE = wordWrap("mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|i\\s+morgen|næste\\s+uge");
const BDAY_CUE_RE = wordWrap("kl\\.?\\s*\\d|inviter\\w*|invitation|\\d+\\s*års\\s+fødselsdag|hold(?:er)?\\s+fødselsdag|har\\s+fødselsdag|skal\\s+(?:til|fejre\\s+\\p{L}+s)\\s+fødselsdag|deler\\s+ud|gave");
const STORY_WORD_RE = wordWrap("læs(?:e|er|te)|historie[rn]?|kapitel|teksten|bogen|arbejd(?:er|e)\\s+(?:[\\p{L}]+\\s+){0,2}med|emne(?:t)?|forløb(?:et)?|film(?:en)?|sang(?:en)?|tema(?:et)?");
const EXT_FLYER_GROUP_RE = wordWrap("(?:information|opslag|nyheder)\\s+udefra|ekstern(?:e)?\\s+(?:info|tilbud|opslag)");
const LLM_ROUTINE_LESSON_RE = ubRegExp(String.raw `^\s*(?:[-•*]\s*)?(?:10['’]?er\s+mad|12['’]?er\s+mad|stille\s+morgen|vælg\s+selv|frikvarter|spisepause|morgensamling|julematematik|julebreve)${UB_END}`, "i");
const LLM_MUNICIPAL_INFO_RE = wordWrap("pasningstakst\\w*|nye\\s+takster|hvad\\s+koster\\s+pasning|forældrebetaling\\w*\\s+(?:stiger|ændres|i\\s+det\\s+nye\\s+år)");
const LLM_NO_ACTION_SENTINEL_RE = ubRegExp(String.raw `^\s*(?:ingen\s+(?:specifik\s+|konkret\s+|særlig\s+)?(?:handling|opgave|ting|aktivitet|ændring)|intet\s+(?:at\s+huske|særligt|nyt|relevant)|ikke\s+relevant|no\s+action|none)${UB_END}`, "i");
const LLM_ROUTINE_CLASSWORK_RE = ubRegExp(String.raw `^\s*(?:vi\s+(?:laver|skriver|arbejder\s+med|læser|hygger|leger|starter\s+med\s+at|skal\s+(?:arbejde\s+med|lave|læse|skrive|øve|gå\s+til\s+fællessamling))|arbejde\s+med\s+emnet${UB_END})|${UB_START}kig\s+gerne${UB_END}|${UB_START}se\s+(?:[\p{L}\d]+\s+){0,3}i\s+garderoben${UB_END}`, "i");
const LLM_BARE_SUBJECT_RE = /^\s*(?:dansk|matematik|engelsk|historie|musik|billedkunst|natur\/?teknologi|kristendom(?:skundskab)?|tysk|fransk|samfundsfag|biologi|geografi|fysik\/?kemi|madkundskab|håndværk\s+og\s+design|fagdag|værksteder|sfo|mini\s*sfo|børnehaveklassen|usu|trivsel(?:\/tirsdag\s+på\s+tværs)?|tirsdag\s+på\s+tværs|stationsundervisning|bevægelse\w*|bevægelsesbånd\w*|bevægelsesrum\w*|motion\w*|sport)\s*\.?\s*$/i;
const GENERELT_BANNER_TITLE_RE = /^(?:\d{4}-\d{2}-\d{2}\s*[·:-]\s*)?generelt\s+om\s+ugen(?:\s*\([^)]*\)|\s*[-–:]\s*(?:for\s+)?uge\s*\d{1,2})?\s*:?\s*$/i;
const PHYSICAL_OR_ADMIN_ACTION_CUE_RE = wordWrap("medbring\\w*|idrætstøj|gymnastiktøj|svømmetøj|badetøj|håndklæde|udetøj|regntøj|termotøj|biblioteksbøger\\w*|konserves\\s*glas|vinkelmåler|tegnetrekant|passer|lineal|chromebook|oplader|genbrugsmaterialer|mælkekarton\\w*|madpakke|drikkedunk|kostume|penalhus|aflyst|aflysning|lukket|udflugt|ekskursion|lejrskole|mobilepay|klassekasse|tilmelding|book(?:e)?|\\d+\\s*(?:,-|kr\\.?|dkk)");
const LEKTIER_WORD_RE = wordWrap("lektie[rn]?");
const PAY_GUARD_RE = wordWrap("mobilepay|klassekasse|indbetal");
const AMOUNT_DKK_RE = ubRegExp(String.raw `(?<![\p{L}\d]|\d\.)(\d{1,3}(?:\.\d{3})+|\d{1,5})(?:[,.]00)?\s*(?:,-|kr\.?|dkk)(?=$|[^\p{L}\d_])`, "i");
const BARE_DK_URL_RE = ubRegExp(String.raw `${UB_START}([a-z0-9-]+(?:\.[a-z0-9-]+)*\.dk(?:\/[^\s)>,\]"']*)?)`, "i");
function isActionableBirthdaySegment(seg) {
    if (ACTION_CUE_NON_BDAY_RE.test(seg))
        return true;
    if (extractExplicitDates(seg, "2026-01-01").length > 0)
        return true;
    if (BDAY_DAY_RE.test(seg))
        return true;
    return BDAY_CUE_RE.test(seg);
}
function isSharedChatterOrGovernanceNoise(text) {
    return (isInstitutionalBudgetOrGovernanceNoise(text) ||
        isCanteenMenuPriceNoise(text) ||
        isUndatedOptionalVolunteerNoise(text) ||
        isSupportContactBoilerplateNoise(text) ||
        OPTIONAL_FLYER_RE.test(text) ||
        BLANK_FORM_OCR_RE.test(text) ||
        (IN_SCHOOL_VISITOR_RE.test(text) && !HARD_FUTURE_ACTION_RE.test(text)) ||
        (UNIT_PRICE_LINE_RE.test(text) && !UNIT_PRICE_OVERRIDE_RE.test(text)) ||
        isPastRecapNoise(text) ||
        (COZY_NOISE_RE.test(text) && !HARD_FUTURE_ACTION_RE.test(text)) ||
        isConditionalReassuranceNoise(text) ||
        isSaveTheDateMereInfo(text));
}
const GUARDED_TYPES_RE = /fødselsdag|foedselsdag/i;
const BARE_SALUTATION_RE = ubRegExp(String.raw `^(?:kære|hej|hejsa|goddag|velkommen|venlig\s+hilsen|med\s+venlig\s+hilsen|mvh|kh|dbh|de\s+bedste\s+hilsner|god\s+weekend|god\s+ferie|hilsen)${UB_END}(?:(?:\d{1,2}\.(?:[A-Za-zÆØÅæøå]|\s*klasse)|[^.!?\n])){0,65}[,.:!?]?$`, "i");
const BARE_WEEKDAY_DATE_HEADER_RE = /^(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)(?:\s+(?:d\.?|den))?\s+\d{1,2}[./]\d{1,2}(?:[./]\d{2,4})?\s*[:\-–]?$/i;
/** Shared noise guard for ONNX rescue candidates before scoring and before emission. */
export function isOnnxCandidateNoise(segment, meta) {
    const trimmed = normalizeSalutationKerning(segment).trim();
    if (!meta?.skipShortCheck && trimmed.length < 14)
        return true;
    return (isStandingPolicyRule(trimmed) ||
        isExtraHardEvalNoise(trimmed, meta) ||
        BARE_SALUTATION_RE.test(trimmed) ||
        BARE_WEEKDAY_DATE_HEADER_RE.test(trimmed) ||
        isBarePhotoHeaderLine(trimmed) ||
        isBareContactLine(trimmed) ||
        isRoutineHomeworkOnly(trimmed) ||
        isParentQuestionNoise(trimmed) ||
        isParentAckReplyNoise(trimmed) ||
        isUndatedCurriculumOrPickupNoise(trimmed, meta) ||
        isBarePackingSectionHeading(trimmed) ||
        isPackingSubbulletNoise(trimmed) ||
        isSharedChatterOrGovernanceNoise(trimmed) ||
        isUndatedCozyAnticipationNoise(trimmed, meta));
}
const hasActionCue = (t, hasInheritedDate = false) => ACTION_CUE_RE.test(t) ||
    hasAssignmentHandinCue(t) ||
    isBioExcursionText(t) ||
    hasThemeDayOrClothingPrepCue(t, hasInheritedDate);
/** Filters conversational chatter, in-school visitor FYIs, canteen prices, external flyers, and blank forms. */
export function isNoiseSegment(segment, context) {
    const trimmed = segment.trim();
    if (trimmed.length < 6 || isStandingPolicyRule(trimmed))
        return true;
    if (isUnanchoredTripCancellation(trimmed) &&
        !HARD_FUTURE_ACTION_RE.test(trimmed)) {
        return true;
    }
    if (isBareContactLine(trimmed) ||
        isExtraHardEvalNoise(trimmed) ||
        isRoutineHomeworkOnly(trimmed) ||
        isParentQuestionNoise(trimmed) ||
        isParentAckReplyNoise(trimmed) ||
        isBarePackingSectionHeading(trimmed) ||
        isPackingSubbulletNoise(trimmed) ||
        isUndatedCurriculumOrPickupNoise(trimmed) ||
        isSharedChatterOrGovernanceNoise(trimmed) ||
        isConversationalNoNewsIntro(trimmed) ||
        isUndatedCozyAnticipationNoise(trimmed))
        return true;
    const unquotedTrimmed = stripQuotedTitles(trimmed);
    const baseCueTarget = STORY_WORD_RE.test(unquotedTrimmed)
        ? unquotedTrimmed
        : trimmed;
    const cueTarget = isProceedsToClassFundOnly(trimmed)
        ? stripClassFundWords(baseCueTarget)
        : baseCueTarget;
    const hasCue = hasActionCue(cueTarget, Boolean(context?.hasInheritedDate));
    if (MENU_DOC_RE.test(trimmed) && !hasCue && !HARD_DEADLINE_RE.test(trimmed))
        return true;
    if (!hasCue)
        return true;
    return (GUARDED_TYPES_RE.test(trimmed) && !isActionableBirthdaySegment(trimmed));
}
/** Identifies third-party external community bulletin posts ("Information udefra" / external offers). */
export function isExternalFlyerGroups(groups) {
    const nonEmpty = groups.map((g) => g.trim()).filter(Boolean);
    return (nonEmpty.length > 0 && nonEmpty.every((g) => EXT_FLYER_GROUP_RE.test(g)));
}
/** True when `text` retains a concrete non-fund action or excursion cue after stripping proceeds-only fund mentions. */
export function hasNonFundActionCue(text) {
    const cleaned = stripClassFundWords(text);
    return hasActionCue(cleaned) || HARD_DEADLINE_RE.test(cleaned);
}
/** Rejects LLM-emitted no-action sentinels, routine menus/homework/classwork, bare subjects, visitor FYIs, flyers, and recaps. */
export function isLlmNoiseAction(action) {
    const text = `${action.title} ${action.quote}`.trim();
    if (!text)
        return true;
    if (isBareContactLine(action.quote))
        return true;
    if (isProceedsToClassFundOnly(action.quote) &&
        (action.type === "betaling" ||
            /klassekasse\w*|indsamling\w*|indbetal\w*/i.test(action.title) ||
            !hasNonFundActionCue(action.quote))) {
        return true;
    }
    if (LLM_NO_ACTION_SENTINEL_RE.test(action.title) ||
        LLM_NO_ACTION_SENTINEL_RE.test(action.quote) ||
        GENERELT_BANNER_TITLE_RE.test(action.title.trim())) {
        return true;
    }
    if (/(?:idrætstøj|gymnastiktøj)/i.test(action.title) &&
        NON_PE_MOVEMENT_RE.test(action.quote) &&
        !PE_UGEPLAN_PRESENCE_RE.test(action.quote)) {
        return true;
    }
    if (isBarePhotoHeaderAction(action))
        return true;
    const unquotedText = stripQuotedTitles(text);
    const cueTarget = STORY_WORD_RE.test(unquotedText) ? unquotedText : text;
    if (LEKTIER_WORD_RE.test(text) &&
        !HARD_DEADLINE_RE.test(unquotedText) &&
        !PHYSICAL_OR_ADMIN_ACTION_CUE_RE.test(unquotedText) &&
        !hasAssignmentHandinCue(unquotedText)) {
        return true;
    }
    const hasCue = hasActionCue(cueTarget, Boolean(action.date));
    if (!hasCue &&
        !HARD_DEADLINE_RE.test(text) &&
        (MENU_DOC_RE.test(text) ||
            LLM_BARE_SUBJECT_RE.test(action.title) ||
            LLM_ROUTINE_LESSON_RE.test(action.title) ||
            LLM_ROUTINE_LESSON_RE.test(action.quote) ||
            LLM_ROUTINE_CLASSWORK_RE.test(action.title) ||
            LLM_ROUTINE_CLASSWORK_RE.test(action.quote))) {
        return true;
    }
    if (LLM_MUNICIPAL_INFO_RE.test(text) &&
        !HARD_DEADLINE_RE.test(text) &&
        !PAY_GUARD_RE.test(text))
        return true;
    if (isRoutineHomeworkOnly(text) ||
        isParentQuestionNoise(action.quote) ||
        isParentQuestionNoise(action.title) ||
        isParentAckReplyNoise(action.quote) ||
        isParentAckReplyNoise(action.title) ||
        isUndatedCurriculumOrPickupNoise(action.quote, {
            date: action.date ?? null,
            deadline: action.deadline,
            timePlace: action.timePlace ?? null,
        }))
        return true;
    if (isPureVikarStaffingNoise(text, hasCue, HARD_DEADLINE_RE.test(text)))
        return true;
    if (isSharedChatterOrGovernanceNoise(text))
        return true;
    if (isConversationalNoNewsIntro(text, Boolean(action.deadline) ||
        hasCue ||
        HARD_DEADLINE_RE.test(text) ||
        PHYSICAL_OR_ADMIN_ACTION_CUE_RE.test(text) ||
        KL_OR_PHONE_OR_URL_RE.test(text)))
        return true;
    if (isUndatedCozyAnticipationNoise(text, action))
        return true;
    if (isConditionalReassuranceNoise(action.quote) ||
        isSaveTheDateMereInfo(action.quote))
        return true;
    return (!action.deadline &&
        (isStandingPolicyRule(action.quote) || isStandingPolicyRule(text)));
}
/** Extracts monetary amount in DKK from Danish payment text. */
export function extractAmountDkk(text) {
    if (isInstitutionalBudgetOrGovernanceNoise(text) ||
        isCanteenMenuPriceNoise(text)) {
        return null;
    }
    const m = AMOUNT_DKK_RE.exec(stripGiftBudgetCaps(text));
    if (!m?.[1])
        return null;
    const amount = Number(m[1].replaceAll(".", ""));
    return Number.isFinite(amount) && amount > 0 ? amount : null;
}
/** Extracts an http(s) or bare .dk URL from Danish school messages/slips. */
export function extractUrl(text) {
    const full = /(https?:\/\/[^\s)>,\]"']+)/i.exec(text);
    if (full?.[1])
        return full[1].replace(/[.,;!?]+$/, "");
    const bare = BARE_DK_URL_RE.exec(text);
    return bare?.[1] ? `https://${bare[1].replace(/[.,;!?]+$/, "")}` : null;
}
