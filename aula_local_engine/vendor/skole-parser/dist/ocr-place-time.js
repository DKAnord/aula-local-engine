import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
const PREPOSITIONAL_VENUE_RE = wordWrap("(?:[Ii]|[Pp]å)\\s+(?:klassen|skolegården|aulaen|gymnastiksalen|svømmehallen|skøjtehallen|skøjtebanen|ishallen|biblioteket|børnehaven|vuggestuen|SFO'?en|hallen|kantinen|bevægelsesrummet|musiklokalet|billedkunstlokalet|madkundskabslokalet|multihallen|multisalen|fællesrummet)");
const LABELED_PLACE_RE = /(?:^|\n)\s*(?:mødested|sted|adresse|lokation)\s*:\s*\r?\n?\s*([^\r\n]+)/i;
const STREET_ADDRESS_RE = ubRegExp(String.raw `${UB_START}([A-ZÆØÅ][a-zæøåA-ZÆØÅ.-]+(?:vej(?:en)?|gade(?:n)?|all[eé](?:en)?|vænge(?:t)?|toft(?:en)?|bakke(?:n)?|park(?:en)?|plads(?:en)?|torv(?:et)?|stræde(?:t)?|sti(?:en)?|boulevard(?:en)?)\s+\d{1,3}[a-zA-Z]?(?:\s*,?\s*(?:\d{4}\s+[A-ZÆØÅa-zæøå-]+|\d+\.?\s*(?:tv|th|mf|sal)\.?))?)${UB_END}`, "");
const VENUE_PREFIX_STOP_RE = /^(?:husk|vi|alle|kære|efter|inden|før|under|på|i|til|fra|med|ved|se|giv|kom|find|skriv|ring|afhent|afhentning|fastelavn|julehygge|juleklip|julefrokost|luciaoptog|skolefest|klassefest|sommerfest|forældrekaffe|forældrefest|bedsteforældredag|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|uge)$/i;
const VENUE_ROOM_RE = ubRegExp(String.raw `${UB_START}((?:[A-ZÆØÅ][a-zæøå]+stuen)|(?:[A-ZÆØÅ][a-zæøåA-ZÆØÅ-]+[ \t]+)?(?:Skole|SFO(?:'?en)?|Klub|Fritidsordning|Børnehave|Vuggestue\w*|Gymnastiksal\w*|Svømmehal\w*|Skøjtehal\w*|Skøjtebane\w*|Ishal\w*|Bibliotek\w*|Fællesrum\w*|Bevægelsesrum\w*|Musiklokale\w*|Billedkunst(?:lokale\w*)?|Madkundskab(?:slokale\w*)?|Idrætshal\w*|Multisal\w*|Kantine\w*|Skolegård\w*|Aula(?:en)?|Hallen))(?![\wæøåÆØÅ-])`, "");
const BARE_DOT_TIME_RANGE_SCAN_RE = /(?<![\d.])(2[0-3]|[01]?\d)\.(\d{2})(\s*(?:[-–—]|til)\s*)(2[0-3]|[01]?\d)\.(\d{2})(?![\d./])/gi;
const SFO_WORD_RE = ubRegExp(`${UB_START}sfo('?en)?${UB_END}`, "gi");
const CAPS_WORD_RE = ubRegExp(`${UB_START}([A-ZÆØÅ]{4,})${UB_END}`, "g");
const LABELED_PLACE_NOISE_RE = ubRegExp(String.raw `^(?:su|svar\s+udbedes|dato|tid|pris|mobilepay)${UB_END}`, "i");
const PREP_REASON_BEFORE_RE = wordWrap("grundet|pga\\.?|aflyst\\s+pga\\.?");
const LUKKET_AFTER_RE = ubRegExp(String.raw `^\s+(?:er\s+)?lukket${UB_END}`, "i");
const TIME_RANGE_EXPR_RES = [
    ubRegExp(String.raw `${UB_START}kl\.?\s*\d{1,2}[:.]\d{2}\s*(?:[-–—]|til)\s*(?:kl\.?\s*)?\d{1,2}[:.]\d{2}|${UB_START}kl\.?\s*\d{1,2}\s*[-–—]\s*\d{1,2}${UB_END}`, "i"),
    ubRegExp(String.raw `(?<![T\d])${UB_START}(?:2[0-3]|[01]?\d):\d{2}\s*(?:[-–—]|til)\s*(?:kl\.?\s*)?(?:2[0-3]|[01]?\d):\d{2}(?!:\d{2})${UB_END}`, "i"),
];
const TIME_SINGLE_EXPR_RES = [
    ubRegExp(String.raw `${UB_START}kl\.?\s*\d{1,2}[:.]\d{2}${UB_END}`, "i"),
    ubRegExp(String.raw `(?<![T\d])${UB_START}(?:2[0-3]|[01]?\d):\d{2}(?!:\d{2})${UB_END}`, "i"),
];
const PROSE_START_END_TIME_RE = ubRegExp(String.raw `(?:(?:vi|børnene|eleverne|klassen|bussen|toget|gruppen|holdet)\s+)?(?:tager\s+afsted|kører(?:\s+afsted)?|går(?:\s+afsted)?|mødes|starter|begynder|afgang|afrejse|mødetid)(?:\s+(?:på\s+)?(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|i\s+dag|i\s+morgen))?(?:\s+(?:d\.?|den)\s+\d{1,2}[./]\d{1,2})?(?:\s+(?:til|på|ved|fra|i)\s+[\p{L}\d-]+(?:\s+[\p{L}\d-]+){0,2})?(?:\s+(?:ca\.?|omkring|fra|kl\.?|klokken)){0,3}\s+(2[0-3]|[01]?\d)[.:](\d{2})(?!(?:\.\d|\d|\/))[^.!?\n]{1,65}?(?:(?:vi|børnene|eleverne|klassen|bussen|toget)\s+)?(?:(?:er\s+)?hjemme|hjemkomst|(?:er\s+)?retur|(?:er\s+)?tilbage(?:\s+(?:på\s+skolen|ved\s+\p{L}+))?|ankomst|slutter|afsluttes|afhentes|afhentning|hentes|færdig(?:e)?)(?:\s+(?:på|ved|i)\s+[\p{L}\d-]+(?:\s+[\p{L}\d-]+){0,2})?(?:\s+(?:seneste?|ca\.?|omkring|til|kl\.?|klokken|ved)){0,3}\s+(2[0-3]|[01]?\d)[.:](\d{2})(?!(?:\.\d|\d|\/))`, "gi");
const PROSE_TIMING_NON_CONT_CUE_RE = wordWrap("medbring\\w*|husk|betal\\w*|indbetal\\w*|mobilepay|klassekasse|s\\.?\\s*u\\.?|svarfrist|tilmelding|aflyst|lukket|udflugt|ekskursion|lejrskole|skøjtehal\\w*|svømmehal\\w*|ishal\\w*|museum|museet|fødselsdag");
const PROSE_DATE_BEFORE_RE = ubRegExp(String.raw `${UB_START}(?:d\.?|den|dato|uge)\s*$`, "i");
const NON_TIME_PLACE_ARTIFACT_RE = ubRegExp(String.raw `${wordWrap("indbetal\\w*|betal\\w*|mobilepay|klassekasse|s\\.?u\\.?|svar\\s+udbedes|tilmelding|sidste\\s+frist|frist|deadline|senest|kr\\.?|dkk").source}|^(?:på\s+)?(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|lordag|søndag|sondag|i\s+dag|i\s+morgen)\.?$`, "i");
const PROMPT_SCHEMA_ECHO_RE = ubRegExp([
    String.raw `${UB_START}klokkeslæt\s+og\s+sted(?:\s*\/\s*adresse)?(?:\s+ordret(?:\s+eller\s+null)?)?${UB_END}`,
    String.raw `${UB_START}dato\s*\/\s*ugedag\s+ordret`,
    String.raw `${UB_START}ordret\s+(?:eller\s+null|fra\s+(?:ocr-)?teksten)${UB_END}`,
    String.raw `${UB_START}kort\s+dansk\s+(?:handling|titel)${UB_END}`,
    String.raw `${UB_START}maks\.?\s*60\s+tegn${UB_END}`,
    String.raw `${UB_START}su-?nummer\s*,\s*beløb`,
    String.raw `${UB_START}beløb\s*,\s*mobilepay\s*\/\s*telefon`,
    String.raw `${UB_START}su-?frist\s+eller\s+link`,
    String.raw `${UB_START}omskriv\s+ikke${UB_END}`,
    String.raw `${UB_START}1-2\s+korte\s+sætninger\s+ordret`,
    String.raw `${UB_START}ordret\s+citat${UB_END}`,
    `${UB_START}yyyy-mm-dd${UB_END}`,
    String.raw `${UB_START}husk\s*\|\s*tur\s*\|\s*foedselsdag`,
    String.raw `${UB_START}skriv\s+al\s+synlig\s+dansk\s+tekst`,
].join("|"), "i");
/** Returns true when an LLM-emitted field echoes prompt schema placeholder instructions. */
export function isPromptSchemaEcho(text) {
    return PROMPT_SCHEMA_ECHO_RE.test(text.trim());
}
/** Normalizes shout-case lines and standalone ALL-CAPS poster words (preserving SFO/SU). */
export function normalizePosterCase(text) {
    const letters = text.match(/[A-Za-zÆØÅæøå]/g) ?? [];
    if (letters.length >= 10) {
        const upperCount = letters.filter((ch) => /[A-ZÆØÅ]/.test(ch)).length;
        if (upperCount / letters.length >= 0.75) {
            const lowered = text
                .toLowerCase()
                .replace(SFO_WORD_RE, (_, suffix) => `SFO${suffix ?? ""}`);
            return lowered.charAt(0).toUpperCase() + lowered.slice(1);
        }
    }
    const normalizedWords = text.replace(CAPS_WORD_RE, (word) => /^SFO$/i.test(word) ? "SFO" : word.toLowerCase());
    return normalizedWords.charAt(0).toUpperCase() + normalizedWords.slice(1);
}
/** True when a line has >=4 letters and >=85% uppercase Danish characters. */
export function isAllCapsHeading(line) {
    const letters = line.match(/[A-Za-zÆØÅæøå]/g) ?? [];
    if (letters.length < 4)
        return false;
    return (letters.filter((c) => /[A-ZÆØÅ]/.test(c)).length / letters.length >= 0.85);
}
function cleanPlaceText(raw) {
    const trimmed = raw.replace(/\s+/g, " ").replace(/[.]+$/, "").trim();
    if (!trimmed)
        return "";
    if (PREPOSITIONAL_VENUE_RE.test(trimmed)) {
        const lower = trimmed
            .toLowerCase()
            .replace(SFO_WORD_RE, (_, suffix) => `SFO${suffix ?? ""}`);
        return lower.charAt(0).toUpperCase() + lower.slice(1);
    }
    return isAllCapsHeading(trimmed) ? normalizePosterCase(trimmed) : trimmed;
}
/** Extracts a labeled, street, prepositional, or named venue/room place from text. */
export function extractPlaceFromText(text) {
    const labeled = LABELED_PLACE_RE.exec(text);
    if (labeled?.[1]) {
        const clean = cleanPlaceText(labeled[1]);
        if (clean && !LABELED_PLACE_NOISE_RE.test(clean))
            return clean;
    }
    const street = STREET_ADDRESS_RE.exec(text);
    if (street?.[1])
        return street[1].trim();
    const prep = PREPOSITIONAL_VENUE_RE.exec(text);
    if (prep?.[0]) {
        const idx = prep.index;
        const before = text.slice(Math.max(0, idx - 32), idx);
        if (!PREP_REASON_BEFORE_RE.test(before))
            return cleanPlaceText(prep[0]);
    }
    for (const m of text.matchAll(ubRegExp(VENUE_ROOM_RE.source, "g"))) {
        const raw = (m[1] ?? "").trim();
        if (!raw)
            continue;
        const after = text.slice((m.index ?? 0) + m[0].length, (m.index ?? 0) + m[0].length + 20);
        if (/^kantine/i.test(raw) && LUKKET_AFTER_RE.test(after))
            continue;
        const words = raw.split(/[ \t]+/);
        if (words.length === 2 && words[0] && VENUE_PREFIX_STOP_RE.test(words[0])) {
            return cleanPlaceText(words[1] ?? raw);
        }
        return cleanPlaceText(raw);
    }
    return null;
}
function collectProseTimeMatches(text) {
    const out = [];
    PROSE_START_END_TIME_RE.lastIndex = 0;
    for (const m of text.matchAll(PROSE_START_END_TIME_RE)) {
        const [full, h1s, m1s, h2s, m2s] = m;
        if (!full || !h1s || !m1s || !h2s || !m2s)
            continue;
        const h1 = Number(h1s);
        const m1 = Number(m1s);
        const h2 = Number(h2s);
        const m2 = Number(m2s);
        if (h1 > 23 || m1 > 59 || h2 > 23 || m2 > 59)
            continue;
        if (h2 * 60 + m2 <= h1 * 60 + m1)
            continue;
        const base = m.index ?? 0;
        const t1Tok = `${h1s}.${m1s}`;
        const t1Colon = `${h1s}:${m1s}`;
        const t1Off = full.indexOf(t1Tok) >= 0 ? full.indexOf(t1Tok) : full.indexOf(t1Colon);
        const t2Tok = `${h2s}.${m2s}`;
        const t2Colon = `${h2s}:${m2s}`;
        const t2Off = full.lastIndexOf(t2Tok) >= 0
            ? full.lastIndexOf(t2Tok)
            : full.lastIndexOf(t2Colon);
        if (t1Off < 0 || t2Off <= t1Off)
            continue;
        const beforeT1 = text.slice(Math.max(0, base + t1Off - 10), base + t1Off);
        const beforeT2 = text.slice(Math.max(0, base + t2Off - 10), base + t2Off);
        if (PROSE_DATE_BEFORE_RE.test(beforeT1) ||
            PROSE_DATE_BEFORE_RE.test(beforeT2)) {
            continue;
        }
        const pad2 = (n) => String(n).padStart(2, "0");
        out.push({
            rangeText: `kl. ${pad2(h1)}:${pad2(m1)}-${pad2(h2)}:${pad2(m2)}`,
            spans: [
                [base + t1Off, base + t1Off + h1s.length + 1 + m1s.length],
                [base + t2Off, base + t2Off + h2s.length + 1 + m2s.length],
            ],
        });
    }
    return out;
}
/** True when a segment is purely a departure/return timing sentence without independent pack/payment/event cues. */
export function isPureProseTimingSentence(text) {
    if (!text || text.length > 140)
        return false;
    return (collectProseTimeMatches(text).length > 0 &&
        !PROSE_TIMING_NON_CONT_CUE_RE.test(text));
}
/** Masks validated prose departure/return clock tokens (e.g. `09.12` / `15.30`) with spaces before date scanning. */
export function maskProseClockTimes(text) {
    const matches = collectProseTimeMatches(text);
    if (matches.length === 0)
        return text;
    const chars = text.split("");
    for (const match of matches) {
        for (const [start, end] of match.spans) {
            for (let i = start; i < end && i < chars.length; i += 1) {
                chars[i] = " ";
            }
        }
    }
    return chars.join("");
}
/** True when a time expression represents an explicit start-end clock range. */
export function isTimeRangeExpression(expr) {
    if (!expr)
        return false;
    return /\d{1,2}(?:[:.]\d{2})?\s*(?:[-–—]|til)\s*(?:kl\.?\s*)?\d{1,2}(?:[:.]\d{2})?/i.test(expr);
}
/** Merges an inherited time range onto an action's `timePlace` when it lacks a clock time. */
export function mergeTimeRangeIntoTimePlace(timePlace, inheritedRange, hasOwnTime) {
    if (!inheritedRange || hasOwnTime)
        return timePlace;
    if (!timePlace)
        return inheritedRange;
    return `${inheritedRange}, ${timePlace}`;
}
/** Resolves unambiguous same-date or single-message time ranges for trip/pack segments lacking a clock time. */
export function createTimeRangeLookup(entries) {
    const docDates = new Set();
    const allRanges = new Set();
    const byDate = new Map();
    for (const entry of entries) {
        for (const d of entry.dates)
            docDates.add(d);
        if (!entry.timeRange)
            continue;
        allRanges.add(entry.timeRange);
        if (entry.dates.length !== 1)
            continue;
        const onlyDate = entry.dates[0];
        if (!onlyDate)
            continue;
        const bucket = byDate.get(onlyDate) ?? new Set();
        bucket.add(entry.timeRange);
        byDate.set(onlyDate, bucket);
    }
    const singleMessageRange = docDates.size <= 1 && allRanges.size === 1
        ? ([...allRanges][0] ?? null)
        : null;
    return (itemDate, paraTimeRange) => {
        if (paraTimeRange && docDates.size <= 1)
            return paraTimeRange;
        if (itemDate) {
            const dateRanges = byDate.get(itemDate);
            if (dateRanges && dateRanges.size === 1) {
                return [...dateRanges][0] ?? null;
            }
            if (dateRanges && dateRanges.size > 1)
                return null;
            if (docDates.size > 1)
                return null;
        }
        return singleMessageRange;
    };
}
/** Indexes non-deadline dates and clock ranges per paragraph so `tur`/`husk` segments can inherit unambiguous trip hours. */
export function buildParagraphTimeRangeResolver(paras, deps) {
    const entries = paras.map((para) => {
        const cleaned = deps.stripHeader(para);
        const expr = cleaned ? deps.findTime(cleaned) : null;
        return {
            dates: cleaned ? deps.extractDates(cleaned) : [],
            timeRange: isTimeRangeExpression(expr) ? expr : null,
            paraTimeRange: isTimeRangeExpression(expr) ? expr : null,
        };
    });
    const lookup = createTimeRangeLookup(entries);
    return (itemDate, paraIndex) => lookup(itemDate, entries[paraIndex]?.paraTimeRange ?? null);
}
/** Finds a valid clock time, dot-separated time range, or prose departure/return pair using `dotGuard`. */
export function findTimeExpressionWithGuard(text, dotGuard) {
    for (const re of TIME_RANGE_EXPR_RES) {
        const m = re.exec(text);
        if (m?.[0])
            return m[0].replace(/\s+/g, " ").trim();
    }
    BARE_DOT_TIME_RANGE_SCAN_RE.lastIndex = 0;
    for (const m of text.matchAll(BARE_DOT_TIME_RANGE_SCAN_RE)) {
        const idx = m.index ?? 0;
        const before = text.slice(Math.max(0, idx - 12), idx);
        const after = text.slice(idx + m[0].length, idx + m[0].length + 6);
        if (dotGuard(m[1] ?? "", m[2] ?? "", m[4] ?? "", m[5] ?? "", before, after)) {
            return m[0].replace(/\s+/g, " ").trim();
        }
    }
    const proseMatch = collectProseTimeMatches(text)[0];
    if (proseMatch)
        return proseMatch.rangeText;
    for (const re of TIME_SINGLE_EXPR_RES) {
        const m = re.exec(text);
        if (m?.[0])
            return m[0].replace(/\s+/g, " ").trim();
    }
    return null;
}
/** Drops LLM time_place values that are purely payment, deadline, RSVP, date, or prompt-echo phrases. */
export function sanitizeLlmTimePlaceWithGuard(raw, hasExplicitDate, timeFinder) {
    if (!raw || isPromptSchemaEcho(raw))
        return null;
    if (timeFinder(raw) || extractPlaceFromText(raw))
        return raw;
    return hasExplicitDate || NON_TIME_PLACE_ARTIFACT_RE.test(raw.trim())
        ? null
        : raw;
}
