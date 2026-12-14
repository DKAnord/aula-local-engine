import { extractDanishPhone, extractMobilePayBox, } from "./contact-extractors.js";
import { coerceNullString, extractDeadlineFromText, extractExplicitDates, groundDate, parseDanishDate, snapHallucinatedYear, } from "./danish-date.js";
import { extractSingleSubjectEventDate, resolveDocAnchorContext, } from "./date-grounding.js";
import { buildSmsRsvpHref, dedupeActions, mergePhotoEventAndRsvp, mergeSameDocBirthdayAndRsvp, } from "./dedupe.js";
import { extractNonDeadlineEventDates } from "./flyer-helpers.js";
import { stripLeadingEmojiAndInviteBoilerplate } from "./flyer-poster-title.js";
import { hasBareHeaderYearTodayToken, mergeProseEventAndRsvp, } from "./flyer-rsvp-reconcile.js";
import { classifyItemType, LEAD_DAYS_BY_TYPE } from "./item-classifier.js";
import { parseLlmResponse } from "./llm-json.js";
import { extractAmountDkk, extractUrl, hasNonFundActionCue, isBarePhotoHeaderAction, isProceedsToClassFundOnly, } from "./noise-filters.js";
export { classifyItemType, extractAmountDkk, extractDanishPhone, extractMobilePayBox, extractUrl, LEAD_DAYS_BY_TYPE, };
import { sanitizeLlmTimePlace } from "./ocr-clean.js";
import { hashContent } from "./pre-layer.js";
import { truncateActionTitle } from "./segment-helpers.js";
import { groundExtractedActionWithSource, hasPaymentCueInSource, } from "./source-grounding.js";
import { wordWrap } from "./unicode-boundary.js";
const REL_TODAY_RE = wordWrap("i\\s+dag|dagens");
function makeActionId(child, source, date, deadline, title) {
    return hashContent(`${child ?? ""}|${source}|${date ?? ""}|${deadline ?? ""}|${title}`);
}
export function calendarEntryToAction(entry) {
    const type = classifyItemType(entry.text);
    const rsvpPhone = extractDanishPhone(entry.text);
    const mobilePayBox = extractMobilePayBox(entry.text);
    const amountDkk = extractAmountDkk(entry.text);
    const url = extractUrl(entry.text);
    const deadline = extractDeadlineFromText(entry.text, entry.date);
    const cleanTitle = truncateActionTitle(stripLeadingEmojiAndInviteBoilerplate(entry.text), 60);
    const action = {
        id: makeActionId(entry.child, "calendar", entry.date, deadline, cleanTitle),
        source: "calendar",
        date: entry.date,
        deadline,
        type,
        title: cleanTitle,
        timePlace: null,
        rsvpPhone,
        mobilePayBox,
        amountDkk,
        url,
        quote: entry.text,
        prepLeadDays: LEAD_DAYS_BY_TYPE[type],
        smsRsvpHref: buildSmsRsvpHref(rsvpPhone, cleanTitle, entry.date),
    };
    if (entry.child)
        action.child = entry.child;
    return action;
}
function maxIsoDate(a, b) {
    if (a && b)
        return a >= b ? a : b;
    return a ?? b;
}
/** Normalizes a single raw LLM item and enforces optional `sourceText` grounding. */
export function normalizeExtractedItem(item, options, context) {
    const source = options.source ?? "prose";
    const rawTitle = coerceNullString(item.title) ?? "Skole-opgave";
    const strippedTitle = stripLeadingEmojiAndInviteBoilerplate(rawTitle) || rawTitle;
    const title = !/^https?:\/\//i.test(strippedTitle) && /^[a-zæøå]/.test(strippedTitle)
        ? strippedTitle.charAt(0).toUpperCase() + strippedTitle.slice(1)
        : strippedTitle;
    const quote = coerceNullString(item.quote) ?? coerceNullString(item.prep_note) ?? title;
    const rsvpOrPay = coerceNullString(item.rsvp_or_pay) ??
        coerceNullString(item.payment_or_rsvp);
    const { anchorToday, isStaleAnchor, anchorWeekStart: effectiveWeekStartIso, } = resolveDocAnchorContext({
        today: options.today,
        publishedDateIso: options.publishedDateIso,
        weekStartIso: options.weekStartIso,
        source: options.source,
        respectPhotoPublishedDate: true,
    });
    const rawTimePlace = coerceNullString(item.time_place);
    const timePlace = sanitizeLlmTimePlace(rawTimePlace, Boolean(rawTimePlace &&
        extractExplicitDates(rawTimePlace, anchorToday).length > 0));
    const dateText = coerceNullString(item.date_text);
    const sourceFieldsText = [quote, rsvpOrPay, timePlace]
        .filter(Boolean)
        .join("\n");
    const itemText = [title, quote, rsvpOrPay, timePlace]
        .filter(Boolean)
        .join(" ");
    const contextForDate = context.singleItem && context.fallbackOcrText && !item.date && !dateText
        ? `${itemText} ${context.fallbackOcrText}`
        : itemText;
    const dlOpts = isStaleAnchor
        ? { rollForwardToday: undefined, allowRollForward: false }
        : undefined;
    const dlRaw = snapHallucinatedYear(parseDanishDate(item.deadline, anchorToday, effectiveWeekStartIso), itemText, anchorToday);
    const dlText = extractDeadlineFromText(sourceFieldsText, anchorToday, effectiveWeekStartIso, dlOpts) ??
        extractDeadlineFromText(title, anchorToday, effectiveWeekStartIso, dlOpts);
    const explicitInSourceFields = extractExplicitDates(sourceFieldsText, anchorToday);
    const truncatedWeekdayEchoToday = dlText === anchorToday &&
        dlRaw !== null &&
        dlRaw !== anchorToday &&
        quote.trimEnd().endsWith("…") &&
        !explicitInSourceFields.includes(dlText);
    const deadline = dlText !== null &&
        !truncatedWeekdayEchoToday &&
        (dlRaw === null ||
            dlRaw === anchorToday ||
            dlRaw === options.today ||
            dlRaw !== dlText)
        ? dlText
        : (dlRaw ?? dlText);
    const rawType = classifyItemType(itemText, item.type);
    const type = context.sourceText &&
        rawType === "betaling" &&
        item.type !== "betaling" &&
        !hasPaymentCueInSource(context.sourceText)
        ? classifyItemType(`${title} ${quote} ${timePlace ?? ""}`, item.type)
        : rawType;
    if (isProceedsToClassFundOnly(quote) &&
        (type === "betaling" ||
            item.type?.toLowerCase() === "betaling" ||
            /klassekasse\w*|indsamling\w*|indbetal\w*/i.test(title) ||
            !hasNonFundActionCue(quote))) {
        return null;
    }
    if (context.sourceText &&
        isProceedsToClassFundOnly(context.sourceText) &&
        (type === "betaling" ||
            item.type?.toLowerCase() === "betaling" ||
            /klassekasse\w*|indsamling\w*|indbetal\w*/i.test(title))) {
        return null;
    }
    const rawDateTrimmed = coerceNullString(item.date);
    const hasNonDlDate = extractExplicitDates(itemText, anchorToday).some((d) => d !== deadline) ||
        REL_TODAY_RE.test(itemText);
    const isDlEcho = deadline !== null &&
        (rawDateTrimmed === options.today ||
            rawDateTrimmed === anchorToday ||
            rawDateTrimmed === deadline) &&
        !hasNonDlDate;
    const isDlOnly = ((type === "svarfrist" || type === "betaling") &&
        rawDateTrimmed === null &&
        deadline !== null &&
        !hasNonDlDate) ||
        isDlEcho;
    let date = isDlOnly
        ? null
        : groundDate(item.date, dateText, contextForDate, anchorToday, effectiveWeekStartIso, options.today);
    if (deadline !== null && date === deadline) {
        const altDate = extractNonDeadlineEventDates(itemText, anchorToday).find((d) => d !== deadline) ??
            extractExplicitDates(itemText, anchorToday).find((d) => d !== deadline) ??
            (context.singleItem && context.fallbackOcrText
                ? extractNonDeadlineEventDates(context.fallbackOcrText, anchorToday).find((d) => d !== deadline)
                : undefined);
        date = altDate ?? null;
    }
    if ((date === options.today || date === anchorToday) &&
        !REL_TODAY_RE.test(itemText) &&
        hasBareHeaderYearTodayToken(context.singleItem && context.fallbackOcrText
            ? `${itemText}\n${context.fallbackOcrText}`
            : itemText, anchorToday)) {
        const scanTxt = context.singleItem && context.fallbackOcrText
            ? context.fallbackOcrText
            : sourceFieldsText;
        const futureDate = extractNonDeadlineEventDates(scanTxt, anchorToday).find((d) => d > options.today && d !== deadline);
        if (futureDate)
            date = futureDate;
    }
    if (date === null && deadline === null && options.subjectHint) {
        date = extractSingleSubjectEventDate(options.subjectHint, anchorToday);
    }
    const ocrFallback = context.fallbackOcrText &&
        (context.singleItem ||
            type === "svarfrist" ||
            type === "foedselsdag" ||
            type === "betaling")
        ? context.fallbackOcrText
        : "";
    const rsvpPhone = extractDanishPhone(itemText) ??
        (type !== "betaling" && ocrFallback
            ? extractDanishPhone(ocrFallback)
            : null);
    const mobilePayBox = extractMobilePayBox(itemText) ??
        ((context.singleItem || type === "betaling") && ocrFallback
            ? extractMobilePayBox(ocrFallback)
            : null);
    const amountDkk = extractAmountDkk(itemText) ??
        ((context.singleItem || type === "betaling") && ocrFallback
            ? extractAmountDkk(ocrFallback)
            : null);
    const url = extractUrl(itemText) ?? (ocrFallback ? extractUrl(ocrFallback) : null);
    const effectiveDate = maxIsoDate(date, deadline);
    if (!options.includePast && effectiveDate && effectiveDate < options.today)
        return null;
    let action = {
        id: makeActionId(options.child, source, date, deadline, title),
        source,
        date,
        deadline,
        type,
        title,
        timePlace,
        rsvpPhone,
        mobilePayBox,
        amountDkk,
        url,
        quote,
        prepLeadDays: LEAD_DAYS_BY_TYPE[type],
        smsRsvpHref: buildSmsRsvpHref(rsvpPhone, title, date),
    };
    if (options.child)
        action.child = options.child;
    if (context.sourceText) {
        const grounded = groundExtractedActionWithSource(action, context.sourceText, anchorToday);
        if (!grounded)
            return null;
        action = grounded;
    }
    return source === "photo" && isBarePhotoHeaderAction(action) ? null : action;
}
export function normalizeLlmOutput(rawResponse, options) {
    const parsed = parseLlmResponse(rawResponse);
    const source = options.source ?? "prose";
    const singleItem = parsed.items.length === 1;
    const sourceText = coerceNullString(options.sourceText);
    const fallbackOcrText = parsed.ocrText ?? sourceText;
    const normalized = [];
    for (const item of parsed.items) {
        const action = normalizeExtractedItem(item, options, {
            singleItem,
            fallbackOcrText,
            sourceText,
        });
        if (action)
            normalized.push(action);
    }
    const afterEventRsvpMerge = source === "photo"
        ? mergePhotoEventAndRsvp(normalized)
        : mergeProseEventAndRsvp(normalized);
    const afterBdayMerge = mergeSameDocBirthdayAndRsvp(afterEventRsvpMerge);
    const deduped = dedupeActions(afterBdayMerge, options.today);
    const result = {
        actions: deduped,
        ocrText: parsed.ocrText,
    };
    if (parsed.parseError)
        result.parseError = parsed.parseError;
    return result;
}
