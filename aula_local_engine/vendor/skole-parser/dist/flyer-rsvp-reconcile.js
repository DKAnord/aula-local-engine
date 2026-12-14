import { AULA_POST_META_LINE_RE, isNonDateDotPrefixBefore, isNonDateSlashUnitAfter, normalizeMellemAbbrBeforeClock, parseDanishDate, RSVP_FOER_DEADLINE_SOURCE, } from "./danish-date.js";
import { buildSmsRsvpHref } from "./dedupe.js";
import { actionsMatchTopic, datedCoversUndatedChild, } from "./dedupe-helpers.js";
import { extractDomainSet, hasConflictingDomain, setsOverlap, } from "./followup-delta.js";
import { isPlausibleDotTimeRange } from "./ocr-clean.js";
import { maskProseClockTimes } from "./ocr-place-time.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
export const SU_DOTS_MASK_RE = /(?<![\p{L}\d_])s\.\s*u(?:\.|(?![\p{L}\d_]))/giu;
const DEADLINE_LEAD_RE = /(?<![\p{L}\d_])(?:s\.?\s*u\.?|senest|svar\s+udbedes|sidste\s+frist|frist|deadline|tilmelding(?:\s+senest)?|inden)(?![\p{L}\d_])/iu;
const MONTH_NAME_ALT = "januar|jan|februar|feb|marts|mar|april|apr|maj|juni|jun|juli|jul|august|aug|september|sept|sep|oktober|okt|november|nov|december|dec";
const EXPLICIT_DATE_TOKEN_RE = ubRegExp(String.raw `${UB_START}\d{4}-\d{2}-\d{2}${UB_END}|(?:^|[^\d])(\d{1,2}\/\d{1,2}(?:\/\d{2,4}|-(?:[2-9]\d|\d{4})(?![/.]\d))?)(?=$|[^\d])|(?:d\.\s*)?\d{1,2}\.?\s+(?:${MONTH_NAME_ALT})\.?(?:\s+\d{4})?(?=$|[^\p{L}\d_])|(?:^|[^\d])(?:[Dd]\.\s*)?\d{1,2}\.\d{1,2}(?:\.\d{2,4})?\.?(?=$|[^\d:])`, "gi");
const MASKED_DOT_ABBR_RE = /(?<![\p{L}\d_])(su|d|kl|nr|ca|evt|pga|ml|maks|max|bl\.a|f\.eks)\./giu;
const SLASH_DATE_PREFIX_RE = ubRegExp(String.raw `(?:${UB_START}(?:d|den)\.?|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)\s*$`, "i");
const RSVP_FOER_SLICE_RE = ubRegExp(RSVP_FOER_DEADLINE_SOURCE, "i");
const BARE_DOT_TIME_RANGE_SCAN_RE = /(?<![\d.])(2[0-3]|[01]?\d)\.(\d{2})(\s*(?:[-–—]|til)\s*)(2[0-3]|[01]?\d)\.(\d{2})(?![\d./])/gi;
const KL_OR_FRA_TIME_RE = /(?<![\p{L}\d_])(?:kl\.?\s*|fra\s+)\d{1,2}[.:]\d{2}(?:\s*[-–]\s*\d{1,2}[.:]\d{2})?/giu;
const BARE_COLON_TIME_RANGE_RE = /(?<![\p{L}\d_])\d{1,2}:\d{2}(?:\s*[-–]\s*\d{1,2}:\d{2})?(?![\p{L}\d_])/gu;
const PHONE_TGT_RE = /^\s*(?:til|på)\s+(?:tlf\.?|telefon|sms|mobil)(?![\p{L}\d_])/iu;
const SKIP_DATE_LINE_RE = /^(?:afsendt|publiceret)\s*:/i;
const DATO_LINE_RE = /^\s*dato\s*:/i;
const lastClause = (s) => s.replace(/.*[.!?;|]/, "").replaceAll("\uE000", ".");
export const unmaskDateScan = (s) => s.replaceAll("\uE000", ".");
function blankClockTimesForDateScan(line) {
    const blank = (m) => " ".repeat(m.length);
    return maskProseClockTimes(normalizeMellemAbbrBeforeClock(line))
        .replace(KL_OR_FRA_TIME_RE, blank)
        .replace(BARE_DOT_TIME_RANGE_SCAN_RE, (m, ...a) => {
        const at = (k) => String(a[k] ?? "");
        const [off, s] = [Number(a[5] ?? 0), at(6)];
        const ok = isPlausibleDotTimeRange(at(0), at(1), at(3), at(4), s.slice(Math.max(0, off - 12), off), s.slice(off + m.length, off + m.length + 6));
        return ok ? blank(m) : m;
    })
        .replace(BARE_COLON_TIME_RANGE_RE, blank);
}
const HEADER_DATE_PRE_RE = /^(?:(?:dato|udsendt|sendt|afsendt|publiceret)\s*:?\s*)?(?:(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)\s+)?(?:(?:d|den)\.?\s*)?$/i;
const HEADER_DATE_MARK_RE = /(?:^|\D)20\d{2}(?:\D|$)|^(?:dato|udsendt|sendt|afsendt|publiceret)(?![\p{L}\d_])/iu;
const NEXT_EVENT_META_RE = /^(?:tid|kl\.?|sted|adresse|mødested)\s*:/i;
const HEADER_YEAR_TODAY_RE = /(?:^|[^\d])(\d{1,2}\/\d{1,2}\s+20\d{2}|\d{1,2}[./-]\d{1,2}[./-]20\d{2}|20\d{2}-\d{2}-\d{2}|\d{1,2}\.?\s+(?:januar|jan|februar|feb|marts|mar|april|apr|maj|juni|jun|juli|jul|august|aug|september|sept|sep|oktober|okt|november|nov|december|dec)\.?\s+20\d{2})(?=$|[^\d])/gi;
const PROSE_RSVP_SEPARATE_RE = wordWrap("samtykke\\w*|allergi\\w*|nødpasning\\w*|ferie-?registrering\\w*|feriepasning\\w*|skole-?hjem\\w*|månedsopgave\\w*|lejrskole\\w*|koloni\\w*");
const PURE_PACKING_QUOTE_RE = /^(?:medbring\w*|tag\s+\S+\s+med|husk\s+(?:at\s+)?medbring\w*|alle\s+(?:børn\w*|elever\w*)\s+(?:skal|bedes)\s+medbring\w*)/i;
/** True when a top-of-letter line only states a document date equal to `todayIso`. */
export function isTopLetterHeaderTodayLine(trimmed, nonEmptyIdx, nextNonEmpty, lineHits, todayIso) {
    if (nonEmptyIdx >= 8 || lineHits.length !== 1)
        return false;
    const hit = lineHits[0];
    if (!hit || hit.dl || hit.iso !== todayIso)
        return false;
    if (NEXT_EVENT_META_RE.test(nextNonEmpty))
        return false;
    if (!HEADER_DATE_MARK_RE.test(trimmed))
        return false;
    return (HEADER_DATE_PRE_RE.test(hit.before.trim()) &&
        /^(?:20\d{2})?[.,\s]*$/.test(hit.after.trim()));
}
/** Collects distinct explicit non-deadline event ISO dates from a flyer/slip, skipping standalone top header dates equal to `todayIso`. */
export function extractNonDeadlineEventDates(text, todayIso) {
    const seen = [];
    let prevPending = false;
    let nonEmptyIdx = -1;
    const rawLines = text.split(/\r?\n/);
    for (let li = 0; li < rawLines.length; li += 1) {
        const trimmed = (rawLines[li] ?? "").trim();
        if (!trimmed ||
            SKIP_DATE_LINE_RE.test(trimmed) ||
            AULA_POST_META_LINE_RE.test(trimmed)) {
            prevPending = false;
            continue;
        }
        nonEmptyIdx += 1;
        const masked = blankClockTimesForDateScan(trimmed)
            .replace(SU_DOTS_MASK_RE, (m) => m.replace(/\./g, "\uE000").replace(/\s+/g, ""))
            .replace(MASKED_DOT_ABBR_RE, "$1\uE000")
            .replace(/(?<=\d)\.(?=\s|$)/g, "\uE000");
        let [lastBoundary, lineDates] = [0, 0];
        const lineHits = [];
        EXPLICIT_DATE_TOKEN_RE.lastIndex = 0;
        for (const m of masked.matchAll(EXPLICIT_DATE_TOKEN_RE)) {
            const full = m[0] ?? "";
            const token = unmaskDateScan(m[1] ?? full).trim();
            const idx = m.index ?? 0;
            const t0 = idx + (/^\D/.test(full) ? 1 : 0);
            const before = unmaskDateScan(masked.slice(Math.max(0, t0 - 20), t0));
            const after = unmaskDateScan(masked.slice(idx + full.length));
            if (/^\d{1,2}\/\d{1,2}$/.test(token) &&
                isNonDateSlashUnitAfter(after) &&
                !SLASH_DATE_PREFIX_RE.test(before))
                continue;
            if (/^\d{1,2}\.\d{1,2}/.test(token) && isNonDateDotPrefixBefore(before))
                continue;
            const iso = parseDanishDate(token, todayIso);
            if (!iso)
                continue;
            const slice = masked.slice(lastBoundary, idx);
            const sliceWithTok = masked.slice(lastBoundary, idx + full.length);
            const dl = DEADLINE_LEAD_RE.test(lastClause(slice)) ||
                RSVP_FOER_SLICE_RE.test(lastClause(sliceWithTok)) ||
                (lineDates === 0 &&
                    !/[.!?;|]/.test(slice) &&
                    !DATO_LINE_RE.test(trimmed) &&
                    prevPending) ||
                PHONE_TGT_RE.test(after);
            lineDates += 1;
            lastBoundary = idx + full.length;
            lineHits.push({
                iso,
                dl,
                before: unmaskDateScan(masked.slice(0, t0)),
                after,
            });
        }
        const nextNonEmpty = rawLines
            .slice(li + 1)
            .map((l) => l.trim())
            .find(Boolean) ?? "";
        if (!isTopLetterHeaderTodayLine(trimmed, nonEmptyIdx, nextNonEmpty, lineHits, todayIso)) {
            for (const h of lineHits)
                if (!h.dl && !seen.includes(h.iso))
                    seen.push(h.iso);
        }
        prevPending =
            lineDates === 0 &&
                DEADLINE_LEAD_RE.test(lastClause(masked.slice(lastBoundary))) &&
                !/[.!?]$/.test(trimmed);
    }
    return seen;
}
/** True when text contains a year-qualified date matching `todayIso` without an adjacent clock time. */
export function hasBareHeaderYearTodayToken(text, todayIso) {
    for (const m of text.matchAll(HEADER_YEAR_TODAY_RE)) {
        const tok = (m[1] ?? "").trim();
        if (!tok || parseDanishDate(tok, todayIso) !== todayIso)
            continue;
        const end = (m.index ?? 0) + (m[0]?.length ?? 0);
        const after = text.slice(end, end + 20);
        if (!/^\s*(?:kl\.?|fra)\s*\d|\d{1,2}[:.]\d{2}/i.test(after))
            return true;
    }
    return false;
}
/** Folds topic-matched or adjacent SMS RSVPs onto compatible prose social/event `husk` cards. */
export function mergeProseEventAndRsvp(items) {
    if (items.length <= 1)
        return items;
    const out = [...items];
    const dropped = new Set();
    for (let rIdx = 0; rIdx < out.length; rIdx += 1) {
        if (dropped.has(rIdx))
            continue;
        const rsvp = out[rIdx];
        if (rsvp?.type !== "svarfrist" || !rsvp.rsvpPhone)
            continue;
        if (rsvp.date !== null && rsvp.date !== rsvp.deadline)
            continue;
        const rText = `${rsvp.title} ${rsvp.quote}`;
        if (PROSE_RSVP_SEPARATE_RE.test(rText))
            continue;
        const rDomains = extractDomainSet(rText);
        const eligible = (p) => Boolean(p &&
            p.type === "husk" &&
            p.date !== null &&
            p.deadline === null &&
            p.rsvpPhone === null &&
            !PURE_PACKING_QUOTE_RE.test(p.quote.trim()) &&
            datedCoversUndatedChild(p.child, rsvp.child) &&
            (rsvp.deadline === null || rsvp.deadline <= p.date) &&
            !hasConflictingDomain(p, rsvp));
        let targetIdx = null;
        if (rIdx > 0 &&
            !dropped.has(rIdx - 1) &&
            eligible(out[rIdx - 1]) &&
            rDomains.size === 0) {
            targetIdx = rIdx - 1;
        }
        else {
            const topicHits = out
                .map((p, idx) => ({ p, idx }))
                .filter(({ p, idx }) => {
                if (idx === rIdx || dropped.has(idx) || !eligible(p))
                    return false;
                const pDomains = extractDomainSet(`${p.title} ${p.quote}`);
                return (actionsMatchTopic(p, rsvp) ||
                    (rDomains.size > 0 && setsOverlap(pDomains, rDomains)));
            });
            if (topicHits.length === 1 && topicHits[0])
                targetIdx = topicHits[0].idx;
        }
        const primary = targetIdx !== null ? out[targetIdx] : undefined;
        if (targetIdx === null || !primary)
            continue;
        const mergedPhone = primary.rsvpPhone ?? rsvp.rsvpPhone;
        out[targetIdx] = {
            ...primary,
            deadline: primary.deadline ?? rsvp.deadline,
            rsvpPhone: mergedPhone,
            url: primary.url ?? rsvp.url,
            smsRsvpHref: buildSmsRsvpHref(mergedPhone, primary.title, primary.date),
        };
        dropped.add(rIdx);
    }
    return out.filter((_, idx) => !dropped.has(idx));
}
