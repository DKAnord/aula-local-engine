import { ACTION_CUE_RE, HARD_DEADLINE_RE } from "./action-cues.js";
import { AULA_POST_META_LINE_RE } from "./danish-date.js";
import { isAllCapsHeading } from "./ocr-clean.js";
import { decolumnizeCollapsedWeeklyTable, findAlignedFallbackSplit, isBareSectionHeadingNoise, isCalloutTitleBeforeBody, isSingleRowKeyValueTable, shouldContinueAcrossBlank, stripTopLetterheadDateLines, } from "./pdf-table-guards.js";
import { isBioExcursionText } from "./skema-rules.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
const MON = "jan(?:uar)?|feb(?:ruar)?|marts?|apr(?:il)?|maj|juni|jun|juli|jul|aug(?:ust)?|sep(?:tember)?|sept|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const WDAY = "mandag|tirsdag|onsdag|torsdag|fredag|lørdag|lordag|søndag|sondag";
const SLOT_P = String.raw `(?:kl\.?\s*)?\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2}`;
const SLOT_RE = new RegExp(`^${SLOT_P}`, "i");
const SLOT_TAIL_RE = new RegExp(`${SLOT_P}$`, "i");
const DAY_LEAD_RE = ubRegExp(`^(?:(?:${WDAY})${UB_END}|(?:d\\.?\\s*)?\\d{1,2}[/.]\\d{1,2}${UB_END})`, "i");
const COL_LEAD_RE = ubRegExp(`^(?:${SLOT_P}|${DAY_LEAD_RE.source.slice(1)})`, "i");
const SHORT_KEY_RE = /^[\p{L}\d\s./-]{1,28}:$/u;
const BARE_DATE_COL_RE = ubRegExp(String.raw `^(?:(?:${WDAY})(?:\s+(?:d\.?|den))?(?:\s+\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?)?|(?:d\.?\s*)?\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?|\d{1,2}\.?\s+(?:${MON})\.?)(?:\s+kl\.?\s*\d{1,2}(?:[:.]\d{2})?(?:\s*[-–]\s*\d{1,2}(?:[:.]\d{2})?)?)?\.?$`, "i");
const TABLE_HDR_RE = /^(?:dag|dato|tid(?:spunkt)?|uge|ugedag|hvornår|fag|programdel|kategori)\.?$/i;
function findSplits(line) {
    const ws0 = line.search(/\S/);
    if (ws0 < 0)
        return [];
    const out = [];
    for (const m of line.matchAll(/ {4,}/g)) {
        const g0 = m.index ?? -1;
        const g1 = g0 + m[0].length;
        if (g0 <= ws0 || g1 >= line.length)
            continue;
        const [l, r] = [line.slice(0, g0).trim(), line.slice(g1).trim()];
        if (!l || !r || SLOT_TAIL_RE.test(l))
            continue;
        if (SHORT_KEY_RE.test(l) && !/:\s*$/.test(r))
            continue;
        out.push([g0, g1, l, r, SLOT_RE.test(l) && !COL_LEAD_RE.test(r)]);
    }
    return out;
}
function scanBlock(lines, start, s0) {
    let [gL, gH, , , slotOnly] = s0;
    let [minR, maxR, twoCol, slotLines, endIdx] = [
        gH,
        gH,
        slotOnly ? 0 : 1,
        slotOnly ? 1 : 0,
        start,
    ];
    const [left, right] = [[s0[2]], [s0[3]]];
    const fit = ([a, b]) => Math.max(gL, a) < Math.min(gH, b) &&
        Math.max(maxR, b) - Math.min(minR, b) <= 8;
    const pickSplit = (cur) => findSplits(cur).find(fit) ??
        findAlignedFallbackSplit(cur, minR, maxR, [
            SLOT_TAIL_RE,
            SHORT_KEY_RE,
            SLOT_RE,
            COL_LEAD_RE,
        ]) ??
        undefined;
    for (let j = start + 1; j < lines.length; j += 1) {
        const cur = lines[j] ?? "";
        if (!cur.trim()) {
            const keepBlank = shouldContinueAcrossBlank(lines, j, gH, minR, (nxt) => Boolean(pickSplit(nxt)), (nxt) => findSplits(nxt).length === 0 &&
                DAY_LEAD_RE.test(nxt.trim()) &&
                nxt.trimEnd().length <= gH - 2 &&
                left.some((x) => DAY_LEAD_RE.test(x)));
            if (!keepBlank)
                break;
            if (left.at(-1) !== "")
                left.push("");
            if (right.at(-1) !== "")
                right.push("");
        }
        else {
            const s = pickSplit(cur);
            if (s) {
                gL = Math.max(gL, s[0]);
                gH = Math.min(gH, s[1]);
                minR = Math.min(minR, s[1]);
                maxR = Math.max(maxR, s[1]);
                if (s[4])
                    slotLines += 1;
                else
                    twoCol += 1;
                left.push(s[2]);
                right.push(s[3]);
            }
            else {
                const ws = cur.search(/\S/);
                if (ws >= minR - 2 && minR >= 12)
                    right.push(cur.trim());
                else if (cur.trimEnd().length <= gH - 2 && ws < Math.max(4, minR - 8))
                    left.push(cur.trim());
                else
                    break;
            }
        }
        endIdx = j;
    }
    const hasTwoCol = twoCol >= 2 ||
        (twoCol >= 1 &&
            slotLines >= 1 &&
            (left.some((x) => DAY_LEAD_RE.test(x)) ||
                right.some((x) => DAY_LEAD_RE.test(x))));
    const oneCol = isSingleRowKeyValueTable(left, right, [
        DAY_LEAD_RE,
        BARE_DATE_COL_RE,
        TABLE_HDR_RE,
    ]);
    if (oneCol)
        return { endIdx, left: [], right: [], passthrough: true };
    return hasTwoCol ? { endIdx, left, right, passthrough: false } : null;
}
/** De-interleaves contiguous >=2-line `pdftotext -layout` 2-column blocks. */
export function decolumnizePdfLayout(rawText, depth = 0) {
    if (!rawText || depth > 2)
        return rawText;
    const rawLines = rawText.replace(/\r\n?/g, "\n").split("\n");
    const lines = depth === 0 ? stripTopLetterheadDateLines(rawLines) : rawLines;
    if (lines.length < 2)
        return lines.join("\n");
    const out = [];
    for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i] ?? "";
        const blk = findSplits(line)
            .sort((a, b) => Number(a[4]) - Number(b[4]))
            .map((s) => scanBlock(lines, i, s))
            .find(Boolean);
        if (!blk) {
            const colBlk = depth === 0
                ? decolumnizeCollapsedWeeklyTable(lines, i, (s) => OPEN_END_RE.test(s) || /[,;\-–]$/.test(s), (s) => SLOT_RE.test(s))
                : null;
            if (colBlk) {
                const l = colBlk.left.join("\n").trim();
                const r = colBlk.right.join("\n").trim();
                if (l)
                    out.push(l);
                if (r)
                    out.push(...(l ? ["", r] : [r]));
                i = colBlk.endIdx;
                continue;
            }
            out.push(line);
            continue;
        }
        if (blk.passthrough) {
            out.push(...lines.slice(i, blk.endIdx + 1));
            i = blk.endIdx;
            continue;
        }
        const l = blk.left.join("\n").trim();
        const r = decolumnizePdfLayout(blk.right.join("\n").trim(), depth + 1);
        if (l)
            out.push(l);
        if (r)
            out.push(...(l ? ["", r] : [r]));
        i = blk.endIdx;
    }
    return out.join("\n");
}
const ABBR_END_RE = /(?:^|[^\p{L}])(?:s\.\s*u|d|kl|tlf|nr|ca|evt|pga|kr|stk|inkl|ekskl|jf|fx|bl\.a|f\.eks)\.$/iu;
export const BULLET_RE = /^(?:[-–*]\s+|•\s*)(.+)$/;
const PROSE_BREAK_RE = ubRegExp(String.raw `^(?:(?:sted|mødested|adresse|lokation|tid|tidspunkt|dato|frist|deadline|sidste\s+frist|emne|bemærk|obs|nb|vigtigt|fra|til|kommentar|svar|pris|beløb|pakkeliste|lektier|forløb|opgave|info(?:rmation)?|generelt\s+om\s+ugen|til\s+kalenderen|klassens\s+kalender)\s*:|(?:generelt\s+om\s+ugen|til\s+kalenderen|klassens\s+kalender|vigtig\s+information|ugeplan|ugebrev|menuplan|madplan|ugemenu)(?:\s+[^\n:]{0,30})?\s*:?$|${SLOT_P}(?:\s|$)|\[?\d{4}-\d{2}-\d{2}${UB_END}|-{3,}$)`, "iu");
export const CAP_WDAY_RE = /^(?:Mandag|Tirsdag|Onsdag|Torsdag|Fredag|Lørdag|Søndag)(?![\p{L}\d_])/u;
const WDAY_HDR_RE = ubRegExp(String.raw `^(?:(?:${WDAY})(?:\s+(?:d\.?|den)\s*(?:\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?|\d{1,2}\.?\s*(?:${MON})\.?))?|(?:d\.?\s*)?\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?(?:\s*:.*)?|\d{1,2}\.\s*(?:${MON})\.?|\d{4}-\d{2}-\d{2}(?:\s*[·:-].*)?)\s*:?$`, "i");
const DATE_LEAD_RE = ubRegExp(`(?:^|\\s)(?:d\\.?|den|på|til|fra|om|senest|inden|${WDAY})$`, "iu");
const OPEN_END_RE = ubRegExp(String.raw `(?:^|\s)(?:til|for|af|med|og|eller|i|på|hos|om|fra|ved|en|et|den|det|de|min|mit|mine|din|dit|jeres|vores|deres|at|som|der|hvis|når|senest|inden|efter|før|mellem|under|over|gennem|omkring|mod|skal|kan|vil|må|har|er|bliver|får|tag|tage|have|give|giv|meld|melde|skriv|skrive|ring|ringe|medbring|medbringe|pak|pakke|overfør|overføre|betal|betale|indbetal|indbetale|besøger|besøge|tager|kører|går|holder|samler|box|boks|mobilepay|sms|tlf|telefon|mobil|via|d\.?|kl\.?|nr\.?|ca\.?|evt\.?|pga\.?)$`, "i");
const SIGN_RE = /^(?:mange\s+hilsner|de\s+bedste\s+hilsner|(?:kærlig|venlig)\s+hilsen|hilsner|hilsen|mvh|kh|dbh)(?![\p{L}\d_])/iu;
const WDAY_COLON_RE = ubRegExp(`^(?:${WDAY})\\s*:`, "i");
const HARD_LINE_RES = [PROSE_BREAK_RE, AULA_POST_META_LINE_RE];
const NEXT_BREAK_RES = [...HARD_LINE_RES, BULLET_RE, /^[-–•*]+$/];
export const PACKING_COLON_HEADER_RE = ubRegExp(String.raw `^(?:(?:husk(?:\s+at)?|alle(?:\s+elever|\s+børn)?\s+(?:skal|bedes)(?:\s+at)?)\s+(?:at\s+)?(?:pakke|medbringe|have\s+med|tage\s+med)|pak(?:\s+(?:gerne\s+)?(?:i\s+(?:rygsækken|tasken|skoletasken|turrygsækken|turtasken)|med))?|pakkeliste|medbring(?:\s+gerne)?|skal\s+medbringes)\s*:\s*$`, "i");
export const isProseBreakOrHeader = (line) => HARD_LINE_RES.some((r) => r.test(line)) || WDAY_HDR_RE.test(line);
function isWrappedTimeTail(prev, line) {
    return (/^[-–]\s*\d{1,2}(?:[:.]\d{2})?\.?$/.test(line) &&
        /(?:kl\.?\s*)?\d{1,2}(?:[:.]\d{2})?$/i.test(prev));
}
function keepBreak(prev, line) {
    if (isWrappedTimeTail(prev, line))
        return "space";
    if (BARE_PACKING_HEADING_RE.test(prev) ||
        BARE_PACKING_HEADING_RE.test(line) ||
        NEXT_BREAK_RES.some((r) => r.test(line)) ||
        (/[.!?:]$/.test(prev) && !ABBR_END_RE.test(prev)) ||
        WDAY_HDR_RE.test(prev) ||
        isAllCapsHeading(line) ||
        (isAllCapsHeading(prev) && !isAllCapsHeading(line))) {
        return "break";
    }
    const prevOpen = OPEN_END_RE.test(prev) || /[,;]$/.test(prev) || /\s[-–]$/.test(prev);
    if (HARD_LINE_RES.some((r) => r.test(prev)) && !prevOpen)
        return "break";
    if (prevOpen)
        return "space";
    if (isCalloutTitleBeforeBody(prev, line, HARD_LINE_RES.some((r) => r.test(prev)) ||
        WDAY_HDR_RE.test(line) ||
        TABLE_HDR_RE.test(prev))) {
        return "colon";
    }
    if (isBareSectionHeadingNoise(prev))
        return "break";
    if (CAP_WDAY_RE.test(line) ||
        (!DATE_LEAD_RE.test(prev) &&
            WDAY_HDR_RE.test(line) &&
            (!/^d\./.test(line) || /:$/.test(line)))) {
        return "break";
    }
    const splitCue = /^[A-ZÆØÅ]/.test(line) &&
        ([ACTION_CUE_RE, SIGN_RE, HARD_DEADLINE_RE].some((r) => r.test(line)) ||
            isBioExcursionText(line) ||
            WDAY_COLON_RE.test(prev));
    return splitCue ? "break" : "space";
}
/** Joins soft single-`\n` line wraps in non-photo prose while keeping headings, bullets, and banners split. */
export function joinSoftProseLineWraps(text) {
    const norm = text.replace(/\r\n?/g, "\n");
    if (!norm.includes("\n"))
        return norm;
    const out = [];
    let inPara = false;
    for (const raw of norm.split("\n")) {
        const line = raw.trim();
        if (!line) {
            out.push("");
            inPara = false;
            continue;
        }
        const mode = inPara ? keepBreak(out[out.length - 1] ?? "", line) : "break";
        if (mode === "break") {
            out.push(line);
            inPara = true;
        }
        else {
            const sep = mode === "colon" ? ": " : " ";
            out[out.length - 1] = `${out[out.length - 1]}${sep}${line}`;
        }
    }
    return out.join("\n");
}
const BARE_PACKING_HEADING_RE = ubRegExp(String.raw `^(?:pak(?:\s+(?:en\s+)?(?:god|lille|stor))?\s+(?:rygsæk(?:ken)?|taske(?:n)?|turrygsæk(?:ken)?|turtaske(?:n)?)|pak\s+i\s+(?:rygsækken|tasken|skoletasken|turrygsækken|turtasken)|husk\s+i\s+(?:tasken|rygsækken)|dette\s+skal\s+med\s+i\s+(?:tasken|rygsækken)|pakkeliste(?:\s+(?:til|for)\s+[\p{L}\d.\s-]{1,28})?|medbring\s+ikke\s+(?:dette|følgende)|hvad\s+skal\s+(?:blive\s+hjemme|med\s+i\s+tasken)|(?:vigtigt\s*[-–:]\s*)?(?:dette\s+)?må\s+ikke\s+medbringes|forbudte\s+ting(?:\s+(?:på|til|i)\s+[\p{L}\d.\s-]{1,28})?|ingen\s+(?:elektronik|slik|legetøj)(?:\s+(?:eller|og)\s+[\p{L}\d.\s-]{1,28})?)\s*[:.]?$`, "i");
const PACKING_SUBBULLET_GEAR_RE = wordWrap("madpakke\\w*|drikkedunk\\w*|håndklæde\\w*|udetøj|regntøj|skiftetøj|termotøj|jakke\\w*|vinterjakke\\w*|flyverdragt\\w*|overtræksbukser\\w*|termoundertøj\\w*|gummistøvl\\w*|støvler\\w*|gåsko|hjemmesko|sokker\\w*|uldsokker\\w*|hue\\w*|vanter\\w*|handsker\\w*|sovepose\\w*|lagen\\w*|stræklagen\\w*|nattøj|sovedyr|lommelygte\\w*|toilettaske\\w*|tandbørste\\w*");
const PACKING_SUBBULLET_DATE_RE = /(?:\d{1,2}[/.]\d{1,2}|(?<![\p{L}\d_])(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|i\s+dag|i\s+morgen|kl\.?\s*\d)(?![\p{L}\d_]))/iu;
const PACKING_SUBBULLET_KEEP_RE = ubRegExp([
    wordWrap([
        "husk\\w*|medbring\\w*|medbragt|pak(?:ke|kes|ker)?|skal|bedes|er|bliver|fordel|tag(?:e|er)?|hav(?:e|er)?|give?r?",
        "meld\\w*|tilmeld\\w*|afmeld\\w*|betal\\w*|indbetal\\w*|overfør\\w*|aflever\\w*|book\\w*|skriv\\w*|ring\\w*",
        "aflyst|aflysning|lukket|ændr\\w*|møder|afgang|slutter|starter|åbner|komme?r?|går|kører|besøger|holder|samler|fejre\\w*",
        "idrætstøj|gymnastiktøj|svømmetøj|badetøj|biblioteksbøger\\w*|chromebook|oplader|vinkelmåler|tegnetrekant|passer|lineal|lommeregner|ordbog|penalhus",
        "konserves\\s*glas|genbrugsmaterialer|mælkekarton\\w*|toiletrull\\w*|æggebakk\\w*|guf|kostume|cykelhjelm",
        "legetøjsdag\\w*|bamsedag\\w*|cykeldag\\w*|løbehjulsdag\\w*|udklædningsdag\\w*|pyjamasdag\\w*|nattøjsdag\\w*",
        "udflugt\\w*|ekskursion\\w*|lejrskole\\w*|fødselsdag\\w*|foedselsdag\\w*|inviter\\w*|jule\\w*|fastelavn\\w*|lucia\\w*",
        "sommerfest\\w*|vinterfest\\w*|skolefest\\w*|forældremøde\\w*|forældrefest\\w*|klassefest\\w*|fællesspisning\\w*",
        "bedsteforældredag\\w*|forældrekaffe\\w*|forældrehygge\\w*|adventshygge\\w*|påskearrangement\\w*|trivselsarrangement\\w*",
        "skovtur\\w*|teatertur\\w*|båltur\\w*|biograf\\w*|bio-?tur\\w*|museum|museet|naturcent\\w*|naturskol\\w*|skøjte\\w*|ishal\\w*|overnatning|forårsværksted\\w*|mobilepay|klassekasse",
    ]).source,
    String.raw `${UB_START}(?:box|boks)\s*(?:[:#-]\s*)?\d`,
    String.raw `(?<![\p{L}\d]|\d\.)\d{1,5}(?:[,.]\d{2})?\s*(?:,-|kr\.?|dkk)${UB_END}`,
    String.raw `${UB_START}\d{8}${UB_END}`,
    String.raw `https?:\/\/`,
].join("|"), "i");
/** Returns true for standalone bare packing-list or verbless section headings lacking concrete items or dates. */
export function isBarePackingSectionHeading(text) {
    const cleaned = text
        .replace(/^[-–•*]\s*/, "")
        .replace(/\s+/g, " ")
        .trim();
    return (Boolean(cleaned) &&
        (BARE_PACKING_HEADING_RE.test(cleaned) ||
            isBareSectionHeadingNoise(cleaned)));
}
/** Returns true for verbless, undated packing-list sub-bullet lines listing only general gear items. */
export function isPackingSubbulletNoise(text) {
    const cleaned = text
        .replace(/^[-–•*]\s*/, "")
        .replace(/\s+/g, " ")
        .trim();
    if (!cleaned)
        return false;
    if (!PACKING_SUBBULLET_GEAR_RE.test(cleaned))
        return false;
    if (PACKING_SUBBULLET_DATE_RE.test(cleaned))
        return false;
    if (HARD_DEADLINE_RE.test(cleaned) || isBioExcursionText(cleaned)) {
        return false;
    }
    return !PACKING_SUBBULLET_KEEP_RE.test(cleaned);
}
