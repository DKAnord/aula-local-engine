import { extractSubjectSwapPackingItem } from "./excursion-guards.js";
import { buildInvitationPosterTitle, extractAllCapsPosterMedbringTitle, extractBirthdaySender, extractNonDeadlineEventDates, foldPackingColonHeaderLines, isPaymentPackSplitLine, isPhotoBlockFollowUp, isSingleCohesiveInvitationFlyer, LEADING_DECORATIVE_EMOJI_RE, mergeProsePaymentSentences, PAY_TOPIC_CONTEXT_RE, splitSentencesPreservingDanish, stripLeadingEmojiAndInviteBoilerplate, } from "./flyer-helpers.js";
import { resolveStaleHandoverSubjectFallback, stripStaleHandoverPrefix, } from "./heuristic-segment-flow.js";
import { ACTION_CUE_RE, isBarePhotoHeaderLine, isProceedsToClassFundOnly, isWarmRecapLeadNoise, PHOTO_EVENT_CUE_RE, TOPIC_SPLIT_RE, } from "./noise-filters.js";
import { extractTimePlace, normalizePosterCase } from "./ocr-clean.js";
import { normalizeSalutationKerning } from "./ocr-danish-repair.js";
import { joinSoftProseLineWraps } from "./pdf-layout-normalize.js";
import { extractAmountDkk, extractDanishPhone, extractMobilePayBox, extractUrl, } from "./post-layer.js";
import { isBioExcursionText } from "./skema-rules.js";
import { buildSpecialBringDayTitle } from "./standing-rule-guard.js";
import { buildThemeDayTitle } from "./themeday-and-prep-rules.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
const PLAN_HEADER_WORD_RE = ubRegExp(String.raw `\p{L}*(?:plan|program|kalender|datoer|oversigt)${UB_END}`, "i");
const HINT_SKIP_RE = ubRegExp(`^(?:ugebrev|ugeplan|menuplan|nyhedsbrev|info|information|besked)${UB_END}|${UB_START}(?:årshjul|årsplan)${UB_END}`, "i");
const GENERIC_DEADLINE_RE = wordWrap("sidste\\s+frist\\s+for\\s+(?:bestilling|tilmelding|aflevering|betaling)|(?:sidste\\s+)?frist\\s+er|deadline\\s+er");
const GENERIC_RSVP_RE = ubRegExp(String.raw `${UB_START}(?:giv(?:e|er)?\s+(?:gerne\s+)?(?:os\s+|mig\s+)?besked(?:\s+til\s+(?:os|mig|stuen|vuggestuen|børnehaven|sfo\w*|pædagog\w*|lærer\w*|kontoret|klassen))?|meld(?:e)?\s+tilbage)${UB_END}`, "i");
const HEAD_TIL_END_RE = ubRegExp(String.raw `[-–]\s*$|${UB_START}til\s*$`, "i");
const TAIL_TIL_START_RE = ubRegExp(`^til${UB_END}`, "i");
export { extractTimePlace, splitSentencesPreservingDanish };
export function groupCohesiveBlocks(paragraph, isPhoto, todayIso = "2026-11-29") {
    const source = isPhoto ? paragraph : joinSoftProseLineWraps(paragraph);
    const rawLines = source
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
    const lines = foldPackingColonHeaderLines(rawLines, todayIso);
    if (lines.length === 0)
        return [];
    const joinedAll = lines.join("\n");
    if (isPhoto && isSingleCohesiveInvitationFlyer(joinedAll, todayIso))
        return [joinedAll];
    const blocks = [];
    let current = [];
    for (const line of lines) {
        const cleanLine = line.replace(/^(?:[-*]\s+|•\s*)/, "");
        const startsBullet = /^(?:[-*]\s+|•\s*)/.test(line);
        const startsNewTopic = TOPIC_SPLIT_RE.test(line) ||
            isPaymentPackSplitLine(cleanLine, current, PHOTO_EVENT_CUE_RE.test(line));
        const prevLine = current[current.length - 1] ?? "";
        const prevEndedSentence = current.length > 0 && /[.!?]$/.test(prevLine);
        const startsUppercaseActionAfterOpenLine = !isPhoto &&
            current.length > 0 &&
            !/[.!?]$/.test(prevLine) &&
            /^[A-ZÆØÅ]/.test(cleanLine.replace(LEADING_DECORATIVE_EMOJI_RE, "")) &&
            (ACTION_CUE_RE.test(cleanLine) || isBioExcursionText(cleanLine));
        const cur0 = current[0] ?? "";
        if (isPhoto &&
            current.length === 1 &&
            !ACTION_CUE_RE.test(cur0) &&
            !PAY_TOPIC_CONTEXT_RE.test(cur0) &&
            (PLAN_HEADER_WORD_RE.test(cur0) || /:$/.test(cur0)) &&
            extractNonDeadlineEventDates(cur0, todayIso).length === 0 &&
            extractNonDeadlineEventDates(cleanLine, todayIso).length > 0) {
            current = [cleanLine];
            continue;
        }
        const curJoined = isPhoto && current.length > 0 ? current.join("\n") : "";
        const curEventDates = curJoined
            ? extractNonDeadlineEventDates(curJoined, todayIso)
            : [];
        const lineEventDates = curJoined
            ? extractNonDeadlineEventDates(cleanLine, todayIso)
            : [];
        const isPhotoFollowUp = Boolean(curJoined) &&
            isPhotoBlockFollowUp(cleanLine, curJoined, curEventDates, lineEventDates);
        const startsDistinctDateEvent = curEventDates.length > 0 &&
            lineEventDates.length > 0 &&
            lineEventDates.some((d) => !curEventDates.includes(d)) &&
            !/^\s*(?:eller|samt|og)\s+\d/i.test(cleanLine);
        const startsDatedAfterNoiseLead = isPhoto &&
            prevEndedSentence &&
            curEventDates.length === 0 &&
            lineEventDates.length > 0 &&
            !PAY_TOPIC_CONTEXT_RE.test(curJoined) &&
            !ACTION_CUE_RE.test(curJoined) &&
            !isBioExcursionText(curJoined) &&
            isWarmRecapLeadNoise(curJoined);
        if (current.length > 0 &&
            !isPhotoFollowUp &&
            (startsBullet ||
                startsNewTopic ||
                startsDistinctDateEvent ||
                startsDatedAfterNoiseLead ||
                startsUppercaseActionAfterOpenLine ||
                (prevEndedSentence &&
                    (ACTION_CUE_RE.test(line) || isBioExcursionText(line))))) {
            blocks.push(current.join("\n"));
            current = [cleanLine];
        }
        else if (current.length > 0 &&
            /^\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2}$/.test(line) &&
            isBioExcursionText(`${prevLine} ${line}`)) {
            current[current.length - 1] = `${prevLine} ${line}`;
        }
        else
            current.push(cleanLine);
    }
    if (current.length > 0)
        blocks.push(current.join("\n"));
    return isPhoto
        ? blocks
        : mergeProsePaymentSentences(blocks.flatMap(splitSentencesPreservingDanish));
}
const HINT_OVERLAP_STOPWORDS = new Set("sidste skoledag mandag tirsdag onsdag torsdag fredag lørdag søndag juleferien ferie inden efter under mellem bestil bestille bestilling tilmeld tilmelding aflever aflevering betal betaling frist deadline skole skolen klasse klasser opslag besked".split(" "));
export function formatTitleWithSubjectHint(subjectHint, seg, deadlineIso) {
    const rawHint = subjectHint
        ?.replace(/\s+/g, " ")
        .replace(LEADING_DECORATIVE_EMOJI_RE, "")
        .trim();
    if (!rawHint || HINT_SKIP_RE.test(rawHint))
        return null;
    const isGenericDeadline = GENERIC_DEADLINE_RE.test(seg);
    const rsvpMatch = GENERIC_RSVP_RE.exec(seg);
    if (seg.length >= 36 && !isGenericDeadline && !rsvpMatch)
        return null;
    const segLow = seg.toLowerCase();
    const normSeg = seg.replace(/\s+/g, " ").trim();
    const overlapWindow = isGenericDeadline || !rsvpMatch
        ? segLow
        : snapTruncatedPrefix(normSeg, 58, 12).toLowerCase();
    const hintTokens = rawHint
        .toLowerCase()
        .replace(/[^a-zæøå0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 5 && !HINT_OVERLAP_STOPWORDS.has(w));
    const hasOverlap = hintTokens.some((tok) => overlapWindow.includes(tok.slice(0, Math.min(tok.length, 6))));
    if (hasOverlap)
        return null;
    const stripped = rawHint.replace(/[.!?:;\s]+$/, "").trim();
    const cut = stripped.slice(0, 41);
    const idx = cut.lastIndexOf(" ");
    const cleanHint = stripped.length <= 40
        ? stripped
        : (idx > 16 ? cut.slice(0, idx) : stripped.slice(0, 40))
            .replace(/\s+(?:til|for|af|i|på|med|om|fra|en|et|den|det|de)$/i, "")
            .trim();
    if (!cleanHint)
        return null;
    if (deadlineIso && isGenericDeadline) {
        const day = Number(deadlineIso.slice(8, 10));
        const month = Number(deadlineIso.slice(5, 7));
        if (Number.isFinite(day) && Number.isFinite(month)) {
            return `${cleanHint} – frist ${day}/${month}`;
        }
    }
    if (rsvpMatch && seg.length >= 60) {
        const cue = rsvpMatch[0].replace(/\s+/g, " ").toLowerCase();
        return `${cleanHint} – ${cue.replace(/^(giv|meld)(?:e|er)?(?=\s|$)/, "$1")}`;
    }
    return `${cleanHint}: ${normalizePosterCase(seg)}`;
}
const DANGLING_END_WORD_RE = /\s+(?:til|for|af|et|en|da|der|og|eller|med|på|i|fra|som|om|ved|at|har|er|bliver|vil|kan|skal|min|mit|mine|din|dit|jeres|vores|kl|d|mellem|eventuelt|evt)$/i;
const DANGLING_TIME_RANGE_RE = /(?:\s+(?:fra|mellem))?(?:\s+kl\.?)?\s+\d{1,2}(?:[:.]\d{2})?(?:\s*(?:[-–]|til))?$/i;
const LINE1_DANGLING_END_RE = /(?:^|\s)(?:til|for|min|mit|mine|din|dit|jeres|vores)$/i;
const BDAY_DANGLING_FALLBACK_RE = /(?:^|\s)(?:til|for|min|mit|mine|din|dit|jeres|vores|hos|af|på|med|fra|om)$/i;
/** Snaps a long normalized string at a word or `·` boundary without dangling words or split time ranges. */
export function snapTruncatedPrefix(clean, maxLen, minHeadLen = 12) {
    if (clean.length <= maxLen)
        return clean;
    const cut = clean.slice(0, maxLen - 1);
    const nextCh = clean[maxLen - 1] ?? " ";
    let head = cut;
    if (!/\s/.test(nextCh)) {
        const boundary = Math.max(cut.lastIndexOf(" "), cut.lastIndexOf("·"));
        if (boundary > minHeadLen)
            head = cut.slice(0, boundary);
    }
    const tail = clean.slice(head.length).trimStart();
    if (HEAD_TIL_END_RE.test(head) ||
        tail.startsWith("-") ||
        tail.startsWith("–") ||
        TAIL_TIL_START_RE.test(tail)) {
        const trimmedRange = head.replace(DANGLING_TIME_RANGE_RE, "").trim();
        if (trimmedRange.length >= minHeadLen)
            head = trimmedRange;
    }
    head = head.replace(/[\s.,;:–\-/·]+$/g, "").trim();
    while (head.length >= Math.max(minHeadLen, 18)) {
        const trimmed = head
            .replace(DANGLING_END_WORD_RE, "")
            .replace(/[\s.,;:–\-/·]+$/g, "")
            .trim();
        if (trimmed === head || trimmed.length < minHeadLen)
            break;
        head = trimmed;
    }
    return `${head || cut.trim()}…`;
}
/** Shortens an action title at word boundaries without dangling prepositions or hyphens. */
export function truncateActionTitle(raw, maxLen = 60) {
    const clean = raw
        .replace(/\s+/g, " ")
        .replace(/[:.]+$/, "")
        .trim();
    if (!clean)
        return "Skole-opgave";
    return snapTruncatedPrefix(clean, maxLen, 12);
}
const ACTION_TITLE_PREFIX_RE = /^(?:det\s+er\s+(?:derfor\s+)?vigtigt(?:,\s*|\s+)at\s+(?:alle\s+)?|husk\s+at\s+|påmindelse\s+om\s+|generelt\s+om\s+ugen\s*[-–:]\s*|opslag\s*:\s*|beskedtråd[^:]*:\s*|vigtig\s+dato[^:]*:\s*)/i;
function cleanActionTitle(raw) {
    const cleaned = stripLeadingEmojiAndInviteBoilerplate(normalizePosterCase(stripStaleHandoverPrefix(stripLeadingEmojiAndInviteBoilerplate(raw)))
        .replace(/^\d{4}-\d{2}-\d{2}\s*·\s*/, "")
        .replace(ACTION_TITLE_PREFIX_RE, "")
        .replace(/^[A-ZÆØÅ][a-zæøå]+\s*\([^)]+\)\s*:\s*/, ""))
        .replace(/\s+/g, " ")
        .replace(/[:.]+$/, "")
        .trim();
    const capped = cleaned
        ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
        : "";
    return truncateActionTitle(capped, 60);
}
export function buildTitleFromSegment(segment, type, subjectHint) {
    const strippedHandover = stripStaleHandoverPrefix(segment);
    const titleSource = normalizeSalutationKerning(strippedHandover || segment);
    const usableLines = titleSource
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 3 &&
        !isBarePhotoHeaderLine(l) &&
        !/^\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2}$/.test(l) &&
        !/^(?:kære\s|sæt\s+kryds|mange\s+hilsner|(?:(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)\s+)?(?:den\s+|d\.?\s*)?\d{1,2}(?:[/.]\d{1,2}(?:[/.]\d{2,4}|-[2-9]\d)?|\.\s*(?:jan|feb|mar|apr|maj|jun|jul|aug|sep|okt|nov|dec)[a-zæøå]*\.?(?:\s+\d{4})?)(?:\s+(?:fra\s+)?kl\.?[\s\d.:–-]+)?\.?\s*:?$)/i.test(l));
    let firstLine = usableLines[0] ?? titleSource;
    const secondLine = usableLines[1];
    if (secondLine &&
        firstLine.length <= 45 &&
        !/[.!?]$/.test(firstLine) &&
        LINE1_DANGLING_END_RE.test(firstLine.replace(/[\s:.,–-]+$/, ""))) {
        firstLine = `${firstLine.trim()} ${secondLine}`;
    }
    if (type === "foedselsdag") {
        const sender = extractBirthdaySender(segment);
        const age = /(?:^|[^\d])(\d{1,2})\s*-?\s*[åaä]?rs\s*(?:f[øoö]dselsdag|havefest|b[øoö]rnefest|fest)/i.exec(segment)?.[1];
        if (sender && age)
            return `${age} års fødselsdag – ${sender}`;
        if (sender)
            return `Fødselsdag – ${sender}`;
        if (age)
            return `${age} års fødselsdag`;
        if (BDAY_DANGLING_FALLBACK_RE.test(firstLine.replace(/[\s:.,–-]+$/, ""))) {
            return "Fødselsdagsinvitation";
        }
    }
    if (/klassekasse/i.test(segment) && !isProceedsToClassFundOnly(segment)) {
        return "Indbetaling til klassekassen";
    }
    if (/salatbar\w*\s+(?:er\s+)?lukket/i.test(segment))
        return "Salatbaren lukket – ekstra madpakke";
    if (/(?:kantine\w*|skolebod\w*|madordning\w*|diner\w*)\s+(?:er\s+)?lukket/i.test(segment))
        return "Kantinen lukket – ekstra madpakke";
    if (/ingen\s+idræt/i.test(segment))
        return "Ingen idræt (skemaændring)";
    if (/skole-?hjem/i.test(segment) &&
        /book|tid\s+til|senest|deadline|frist|tilmeld/i.test(segment))
        return "Book skole-hjem samtale";
    if (/ferie-?registrering/i.test(segment))
        return "Ferie-registrering";
    const swapPackItem = extractSubjectSwapPackingItem(segment);
    if (swapPackItem)
        return truncateActionTitle(`Husk ${swapPackItem} (fag byttet rundt)`, 60);
    const specialDayTitle = buildSpecialBringDayTitle(segment) ?? buildThemeDayTitle(segment, type);
    if (specialDayTitle)
        return truncateActionTitle(specialDayTitle, 60);
    const hintFallback = strippedHandover !== segment && usableLines.length === 0
        ? resolveStaleHandoverSubjectFallback(subjectHint, HINT_SKIP_RE)
        : null;
    if (hintFallback)
        return cleanActionTitle(hintFallback);
    const flyerTitle = extractAllCapsPosterMedbringTitle(segment, truncateActionTitle) ??
        buildInvitationPosterTitle(titleSource, truncateActionTitle);
    if (flyerTitle)
        return flyerTitle;
    return cleanActionTitle(firstLine);
}
export function extractRsvpPaySnippet(segment) {
    const parts = [];
    const amount = extractAmountDkk(segment);
    const mp = extractMobilePayBox(segment);
    const phone = extractDanishPhone(segment);
    const url = extractUrl(segment);
    if (amount !== null)
        parts.push(`${amount} kr.`);
    if (mp)
        parts.push(`MobilePay ${mp}`);
    if (phone)
        parts.push(`SU ${phone}`);
    if (url)
        parts.push(url);
    return parts.length > 0 ? parts.join(" · ") : null;
}
