import { hasAssignmentHandinCue } from "./action-cues.js";
import { isWithinCalendarHorizon } from "./calendar-noise.js";
import { parseDanishDate, resolveSchoolYearDate } from "./danish-date.js";
import { ACTION_CUE_RE, HARD_DEADLINE_RE } from "./noise-filters.js";
import { decolumnizePdfLayout } from "./pdf-layout-normalize.js";
import { isBioExcursionText } from "./skema-rules.js";
import { hasProseEventOrClosureCue } from "./standing-rule-guard.js";
import { SCHOOL_THEME_DAY_RE } from "./themeday-and-prep-rules.js";
import { UB_END, UB_START, ubRegExp } from "./unicode-boundary.js";
const ACTION_PRESERVE_RE = ubRegExp(String.raw `(?:deadline|månedsopgave|medbring|vinkelmåler|tegnetrekant|en\s+passer|passer\s+(?:og|til)|lineal|chromebook|oplader|genbrugsmaterialer|aflyst|ingen\s+(?:idræt|svøm\w*|gymnastik|udeskole|bibliotek\w*|mini-?bib\w*|bio(?:graf\w*)?)|svøm|badetøj|udeskole|lukket|kantine|skolebod|forældremøde|koncert|\p{L}*gudstjeneste\w*|(?:i|til)\s+\p{L}*kirke(?:n)?|${UB_START}tur${UB_END}|udflugt|ekskursion|lejrskole|fagdag\s+ud\s+af\s+huset|ud\s+af\s+huset|skøjtehal\w*|skøjtebane\w*|ishal\w*|vi\s+tager\s+(?:bussen|toget)|cykle\w*\s+rundt|gå-?selv|juleklippedag|bibliotek|mini-?bib|konservesglas|guf|krus|glemt(?:e)?\s+tøj|glemtekass\w*|tømm(?:er|es)|aftenåbning\w*|aftenpasning\w*|skriv(?:e)?\s+(?:meget\s+)?(?:gerne\s+)?(?:[\p{L}\d]+\s+){0,2}til\s+(?:os|mig|lærer)|mobilepay|tilmelding|aflevering|skole-hjem|biograf\w*|bio-?tur\w*|${UB_START}(?:i|til|på)\s+bio${UB_END})`, "i");
const TIMETABLE_SLOT_RE = ubRegExp(String.raw `^\s*\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}${UB_END}`, "");
const ROUTINE_LINE_RE = /^\s*(?:[-•*]\s*)?(?:10['’,]?er\s+mad|12['’,]?er\s+mad|stille\s+morgen.*|sfo\s+madpakke|vælg\s+selv.*|frikvarter|spisepause)\s*$/i;
const BARE_TIMETABLE_SUBJECT_RE = /^\s*(?:[-•*]\s*)?(?:dansk|matematik|engelsk|historie|musik|billedkunst|natur\/?teknologi|kristendom(?:skundskab)?|tysk|fransk|samfundsfag|biologi|geografi|fysik\/?kemi|madkundskab|håndværk\s+og\s+design|fagdag|værksteder|sfo|mini\s*sfo(?:\s+med\s+[^\n]{1,30})?|børnehaveklassen|usu|trivsel(?:\/tirsdag\s+på\s+tværs)?|tirsdag\s+på\s+tværs|stationsundervisning|bevægelse\w*|bevægelsesbånd\w*|bevægelsesrum\w*|motion\w*|sport|lærer\s*:[^\n]{1,40})\s*\.?\s*$/i;
const PHONICS_LINE_RE = /(?:hop\s+om\s+bord.*bogstav|ugens\s+bogstav\s*:|bogstavarbejde\s*:)/i;
const EASYIQ_BANNER_RE = /^\s*(?:\d{4}-\d{2}-\d{2}\s*[·:-]\s*)?generelt\s+om\s+ugen(?:\s*[-–:]\s*(?:for\s+)?uge\s*\d{1,2})?\s*:?\s*$/i;
const CALENDAR_HEADER_RE = /^(?:til\s+kalenderen|klassens\s+kalender)\s*:?\s*$/i;
const PUBLISHED_LINE_RE = /^(?:publiceret|afsendt|dato)\s*:\s*(\d{4}-\d{2}-\d{2})[^\n]*$/i;
const PUBLISHED_INLINE_RE = /\s*\|\s*(?:publiceret|afsendt)\s*:\s*(\d{4}-\d{2}-\d{2})[^|\n]*/gi;
function fnv1a32(input, seed) {
    let hash = seed >>> 0;
    for (let i = 0; i < input.length; i += 1) {
        hash ^= input.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, "0");
}
/** Deterministic 16-hex-char hash over whitespace-normalized text (runtime-agnostic). */
export function hashContent(input) {
    const normalized = input.replace(/\s+/g, " ").trim();
    const h1 = fnv1a32(normalized, 0x811c9dc5);
    const h2 = fnv1a32(`v2:${normalized}`, 0x9e3779b9);
    return `${h1}${h2}`;
}
export function extractStructuredCalendar(rawText, todayIso, child, options) {
    const lines = rawText.split(/\r?\n/);
    const entries = [];
    const lineKinds = [];
    const dotCalRe = /^[Dd]\.?\s*(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?\.?\s+(.+)$/;
    const colonCalRe = /^(\d{1,2}\/\d{1,2}(?:\s+og\s+\d{1,2}\/\d{1,2})*)\s*:\s*(.+)$/i;
    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) {
            lineKinds.push("blank");
            continue;
        }
        if (CALENDAR_HEADER_RE.test(trimmed)) {
            lineKinds.push("header");
            continue;
        }
        const dotMatch = dotCalRe.exec(trimmed);
        if (dotMatch?.[1] && dotMatch[2] && dotMatch[4]) {
            const explicitYear = dotMatch[3] ? Number(dotMatch[3]) : undefined;
            const iso = resolveSchoolYearDate(Number(dotMatch[2]), Number(dotMatch[1]), todayIso, explicitYear);
            if (iso) {
                const entryText = dotMatch[4].trim();
                if (iso >= todayIso &&
                    isWithinCalendarHorizon(iso, todayIso, entryText, options?.maxLookaheadDays)) {
                    const item = {
                        date: iso,
                        rawDate: `${dotMatch[1]}.${dotMatch[2]}`,
                        text: entryText,
                    };
                    if (child)
                        item.child = child;
                    entries.push(item);
                }
                lineKinds.push("calendar");
                continue;
            }
        }
        const colonMatch = colonCalRe.exec(trimmed);
        if (colonMatch?.[1] && colonMatch[2]) {
            const dateTokens = colonMatch[1].split(/\s+og\s+/i);
            const parsedPairs = [];
            for (const token of dateTokens) {
                const iso = parseDanishDate(token, todayIso);
                if (iso)
                    parsedPairs.push({ rawDate: token.trim(), iso });
            }
            if (parsedPairs.length > 0) {
                const text = colonMatch[2].trim();
                for (const pair of parsedPairs) {
                    if (pair.iso >= todayIso &&
                        isWithinCalendarHorizon(pair.iso, todayIso, text, options?.maxLookaheadDays)) {
                        const item = {
                            date: pair.iso,
                            rawDate: pair.rawDate,
                            text,
                        };
                        if (child)
                            item.child = child;
                        entries.push(item);
                    }
                }
                lineKinds.push("calendar");
                continue;
            }
        }
        lineKinds.push("other");
    }
    const kept = [];
    for (let i = 0; i < lines.length; i += 1) {
        const kind = lineKinds[i];
        const line = lines[i] ?? "";
        if (kind === "calendar")
            continue;
        if (kind === "header") {
            let hasRemainingAfter = false;
            for (let j = i + 1; j < lines.length; j += 1) {
                if (lineKinds[j] === "blank")
                    continue;
                hasRemainingAfter = lineKinds[j] === "other";
                break;
            }
            if (!hasRemainingAfter)
                continue;
        }
        kept.push(line);
    }
    return {
        entries,
        remainingText: kept
            .join("\n")
            .replace(/\n{3,}/g, "\n\n")
            .trim(),
    };
}
export function stripTimetableBoilerplate(rawText) {
    const kept = [];
    const rawLines = rawText.split(/\r?\n/);
    for (let i = 0; i < rawLines.length; i += 1) {
        const line = rawLines[i] ?? "";
        const trimmed = line.trim();
        if (!trimmed) {
            kept.push("");
            continue;
        }
        const prevTrimmed = (rawLines[i - 1] ?? "").trim();
        const isBioTimeContinuation = /^\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2}$/.test(trimmed) &&
            isBioExcursionText(`${prevTrimmed} ${trimmed}`);
        if (ACTION_PRESERVE_RE.test(trimmed) ||
            hasAssignmentHandinCue(trimmed) ||
            isBioExcursionText(trimmed) ||
            hasProseEventOrClosureCue(trimmed) ||
            SCHOOL_THEME_DAY_RE.test(trimmed) ||
            isBioTimeContinuation) {
            kept.push(line);
            continue;
        }
        if (TIMETABLE_SLOT_RE.test(trimmed) ||
            ROUTINE_LINE_RE.test(trimmed) ||
            BARE_TIMETABLE_SUBJECT_RE.test(trimmed) ||
            PHONICS_LINE_RE.test(trimmed) ||
            EASYIQ_BANNER_RE.test(trimmed)) {
            continue;
        }
        kept.push(line);
    }
    return kept
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}
export function stripPublishedMetadata(rawText) {
    let publishedDate;
    const cleanedLines = [];
    for (const line of rawText.split(/\r?\n/)) {
        const trimmed = line.trim();
        const lineMatch = PUBLISHED_LINE_RE.exec(trimmed);
        if (lineMatch?.[1]) {
            publishedDate ??= lineMatch[1];
            continue;
        }
        let nextLine = line;
        for (const inlineMatch of line.matchAll(PUBLISHED_INLINE_RE)) {
            if (inlineMatch[1])
                publishedDate ??= inlineMatch[1];
        }
        nextLine = nextLine.replace(PUBLISHED_INLINE_RE, "");
        cleanedLines.push(nextLine);
    }
    const body = cleanedLines
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
    return publishedDate ? { body, publishedDate } : { body };
}
function splitLongParagraph(paragraph, maxChars) {
    if (paragraph.length <= maxChars)
        return [paragraph];
    const out = [];
    let current = "";
    for (const line of paragraph.split(/\r?\n/)) {
        if (line.length > maxChars) {
            if (current) {
                out.push(current);
                current = "";
            }
            for (let i = 0; i < line.length; i += maxChars) {
                out.push(line.slice(i, i + maxChars));
            }
            continue;
        }
        const candidate = current ? `${current}\n${line}` : line;
        if (candidate.length > maxChars) {
            out.push(current);
            current = line;
        }
        else {
            current = candidate;
        }
    }
    if (current)
        out.push(current);
    return out;
}
export function prepareTextChunks(rawText, options) {
    const maxChars = options.maxChunkChars ?? 2800;
    const kind = options.kind ?? "prose";
    const label = options.label ??
        (options.child ? `${options.child} ugebrev` : "Aula-tekst");
    const { entries: calendarEntries, remainingText } = extractStructuredCalendar(decolumnizePdfLayout(rawText), options.today, options.child);
    const stripped = stripTimetableBoilerplate(remainingText);
    const { body, publishedDate } = stripPublishedMetadata(stripped);
    if (!body) {
        return { chunks: [], calendarEntries };
    }
    const paragraphs = body
        .split(/\n\s*\n+/)
        .map((p) => p.trim())
        .filter(Boolean)
        .flatMap((p) => splitLongParagraph(p, maxChars));
    const rawChunks = [];
    let buf = "";
    for (const para of paragraphs) {
        const candidate = buf ? `${buf}\n\n${para}` : para;
        if (candidate.length > maxChars && buf) {
            rawChunks.push(buf);
            buf = para;
        }
        else {
            buf = candidate;
        }
    }
    if (buf)
        rawChunks.push(buf);
    const chunks = rawChunks.map((text, idx) => {
        const chunk = {
            kind,
            label: rawChunks.length > 1
                ? `${label} (${idx + 1}/${rawChunks.length})`
                : label,
            contentHash: hashContent(text),
            text,
        };
        if (options.child)
            chunk.child = options.child;
        if (publishedDate)
            chunk.publishedDate = publishedDate;
        return chunk;
    });
    return { chunks, calendarEntries };
}
const DATE_CONTEXT_LINE_RE = ubRegExp(String.raw `${UB_START}(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|\d{1,2}[/.]\d{1,2})${UB_END}|:\s*$`, "i");
const SECTION_HEADER_RE = /^(?:(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)\s+(?:d\.?\s*)?\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?\.?|uge\s*\d+|til\s+kalenderen|klassens\s+kalender|generelt\s+om\s+ugen)\s*:?\s*$/i;
/** Packs action-bearing lines (plus preceding date cues and active day headers) into compact LLM budgets. */
export function selectActionDenseInput(chunks, maxChars) {
    const joined = chunks.map((c) => c.text).join("\n\n");
    if (joined.length <= maxChars)
        return joined;
    const lines = joined.split(/\r?\n/);
    const keepIdx = new Set();
    let lastSectionHeaderIdx;
    for (let i = 0; i < lines.length; i += 1) {
        const line = (lines[i] ?? "").trim();
        if (!line)
            continue;
        if (SECTION_HEADER_RE.test(line)) {
            lastSectionHeaderIdx = i;
        }
        if (ACTION_PRESERVE_RE.test(line) ||
            ACTION_CUE_RE.test(line) ||
            HARD_DEADLINE_RE.test(line) ||
            isBioExcursionText(line)) {
            if (lastSectionHeaderIdx !== undefined && lastSectionHeaderIdx !== i) {
                keepIdx.add(lastSectionHeaderIdx);
            }
            if (i > 0) {
                const prev = (lines[i - 1] ?? "").trim();
                if (prev && DATE_CONTEXT_LINE_RE.test(prev))
                    keepIdx.add(i - 1);
            }
            keepIdx.add(i);
        }
    }
    if (keepIdx.size === 0)
        return joined.slice(0, maxChars);
    const out = [];
    let len = 0;
    for (const idx of [...keepIdx].sort((a, b) => a - b)) {
        const line = (lines[idx] ?? "").trim();
        if (!line)
            continue;
        const add = out.length > 0 ? line.length + 1 : line.length;
        if (len + add > maxChars) {
            if (out.length === 0)
                out.push(line.slice(0, maxChars));
            break;
        }
        out.push(line);
        len += add;
    }
    return out.length > 0 ? out.join("\n") : joined.slice(0, maxChars);
}
