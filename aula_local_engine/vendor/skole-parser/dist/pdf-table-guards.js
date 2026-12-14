import { extractDanishPhone, extractMobilePayBox, } from "./contact-extractors.js";
import { extractExplicitDates, parseDanishDate } from "./danish-date.js";
import { findTimeExpression, isAllCapsHeading } from "./ocr-clean.js";
import { SPECIAL_BRING_DAY_RE } from "./standing-rule-guard.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
const [u, w] = [ubRegExp, wordWrap];
const MON = "jan(?:uar)?|feb(?:ruar)?|marts?|apr(?:il)?|maj|juni|jun|juli|jul|aug(?:ust)?|sep(?:tember)?|sept|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const WDAY = "mandag|tirsdag|onsdag|torsdag|fredag|lørdag|lordag|søndag|sondag";
const DD = `(?:${WDAY})\\s+(?:d\\.?\\s*)?\\d{1,2}[/.]\\d{1,2}(?:[/.]\\d{2,4})?`;
const PFX = `(?:(?:udsendt|afsendt|sendt|publiceret|dato)\\s*:?\\s*)?(?:(?:${WDAY})\\s+)?(?:(?:d|den)\\.?\\s*)?`;
const YR_D = `${PFX}(?:\\d{1,2}[/.]\\d{1,2}[/.]20\\d{2}|\\d{1,2}[/.]\\d{1,2}\\s+20\\d{2}|\\d{1,2}\\.?\\s+(?:${MON})\\.?\\s+20\\d{2})\\.?`;
const NO_YR_S = `^${PFX}(?:\\d{1,2}[/.]\\d{1,2}|\\d{1,2}\\.?\\s+(?:${MON})\\.?)\\.?$`;
const [PUB_RE, YR_HDR_RE, NO_YR_RE, SFX_RE] = [
    u(`^(?:udsendt|afsendt|sendt|publiceret)${UB_END}`, "i"),
    u(`^${YR_D}$`, "i"),
    u(NO_YR_S, "i"),
    u(`(${YR_D})$`, "i"),
];
const NOUN_RE = w("info\\w*|forældre|program|pakkeliste|betaling|ugeplan|ugebrev|klassebrev|nyhedsbrev|brev|feriebrev|overnatning|dato");
const META_NXT_RE = /^(?:tid|tidspunkt|kl\.?|sted|mødested|adresse|lokation)\s*:/i;
const KL_T_RE = u(`${UB_START}kl\\.?${UB_END}|\\d{1,2}:\\d{2}`, "i");
const later = (ls, i, iso) => extractExplicitDates(ls.slice(i).join("\n"), iso).some((d) => d > iso);
function nxtTrim(ls, j) {
    for (let k = j + 1; k < ls.length; k += 1) {
        const v = (ls[k] ?? "").trim();
        if (v)
            return v;
    }
    return "";
}
function parseHdr(tok, tail) {
    const s = tail ? `${tok.trim()} ${tail.trim()}` : tok.trim();
    if (!s || KL_T_RE.test(s) || !YR_HDR_RE.test(s))
        return null;
    const clean = s.replace(/^(?:udsendt|afsendt|sendt|publiceret|dato)\s*:?\s*/i, "");
    const iso = parseDanishDate(clean.trim(), "2026-11-30");
    return iso ? { iso, pub: PUB_RE.test(s), wrap: Boolean(tail) } : null;
}
function matchRight(raw, nxt) {
    const wide = /^(.*?\S)( {6,})(\S.*)$/.exec(raw);
    if (wide?.[3]) {
        const r = wide[3].trim();
        const nw = /^(.*?\S)( {12,})(20\d{2})$/.exec(nxt);
        const hit = parseHdr(r) ?? (NO_YR_RE.test(r) && nw?.[3] ? parseHdr(r, nw[3]) : null);
        return hit
            ? {
                ...hit,
                keep: (wide[1] ?? "").trimEnd(),
                nw: hit.wrap ? nw?.[1]?.trimEnd() : undefined,
            }
            : null;
    }
    const t = raw.trim();
    const m = SFX_RE.exec(t);
    const idx = m?.index ?? -1;
    const pfx = idx > 1 && /\s/.test(t[idx - 1] ?? "") ? t.slice(0, idx).trim() : "";
    const hit = m?.[1] && pfx && pfx.length <= 85 ? parseHdr(m[1]) : null;
    if (!hit || /[.!?]$|[.!?]\s/.test(pfx) || findTimeExpression(pfx))
        return null;
    const bad = SAL_RE.test(pfx) || VERB_RE.test(pfx) || DANGLE_RE.test(pfx);
    if (bad || META_NXT_RE.test(nxt.trim()))
        return null;
    const ok = hit.pub || /[·•]/.test(pfx) || NOUN_RE.test(pfx);
    return ok ? { ...hit, keep: pfx, nw: undefined } : null;
}
/** Strips top-of-letter publication/masthead date lines when followed by later body dates. */
export function stripTopLetterheadDateLines(lines) {
    const out = [...lines];
    for (let i = 0, n = 0; i < out.length && n < 8; i += 1) {
        const t = (out[i] ?? "").trim();
        if (!t)
            continue;
        n += 1;
        const nxt = out[i + 1] ?? "";
        const rm = matchRight(out[i] ?? "", nxt);
        const rSkip = i + (rm?.nw !== undefined ? 2 : 1);
        if (rm && (rm.pub || later(out, rSkip, rm.iso))) {
            out[i] = rm.keep;
            if (rm.nw !== undefined)
                out[i + 1] = rm.nw;
            continue;
        }
        const nt = nxt.trim();
        const yr = NO_YR_RE.test(t) && /^20\d{2}$/.test(nt) ? nt : undefined;
        const st = parseHdr(t) ?? (yr ? parseHdr(t, yr) : null);
        const skip = i + (st?.wrap ? 2 : 1);
        const allow = st && !META_NXT_RE.test(nxtTrim(out, skip - 1));
        if (allow && (st.pub || later(out, skip, st.iso))) {
            out[i] = "";
            if (st.wrap)
                out[i + 1] = "";
        }
    }
    return out;
}
/** Finds an aligned `2+`-space column split matching an established 2-column block's right edge. */
export function findAlignedFallbackSplit(ln, minR, maxR, [tailRe, keyRe, slotRe, leadRe]) {
    const ws0 = minR < 20 ? -1 : ln.search(/\S/);
    if (ws0 < 0 || !tailRe || !keyRe || !slotRe || !leadRe)
        return null;
    let best = null;
    for (const m of ln.matchAll(/ {2,}/g)) {
        const g0 = m.index ?? -1;
        const g1 = g0 + m[0].length;
        if (g0 <= ws0 || g1 >= ln.length || g1 < minR - 3 || g1 > maxR + 3)
            continue;
        const [l, r] = [ln.slice(0, g0).trim(), ln.slice(g1).trim()];
        if (!l || !r || tailRe.test(l) || (keyRe.test(l) && !/:\s*$/.test(r)))
            continue;
        const d = Math.abs(g1 - (minR + maxR) / 2);
        if (!best || d < best.d)
            best = { d, s: [g0, g1, l, r, slotRe.test(l) && !leadRe.test(r)] };
    }
    return best?.s ?? null;
}
/** Bridges internal blank lines inside a 2-column block when either column or a later split continues. */
export function shouldContinueAcrossBlank(ls, idx, gH, minR, hasSplit, isDay) {
    const nxt = nxtTrim(ls, idx);
    if (!nxt)
        return false;
    if (hasSplit(nxt) || isDay(nxt))
        return true;
    let k = idx + 1;
    while (k < ls.length && !(ls[k] ?? "").trim())
        k += 1;
    const rawNxt = ls[k] ?? "";
    const ws = rawNxt.search(/\S/);
    if (ws >= minR - 2 && minR >= 12)
        return true;
    if (rawNxt.trimEnd().length > gH - 2 || ws >= Math.max(4, minR - 8))
        return false;
    for (let m = k + 1; m < ls.length; m += 1) {
        const p = ls[m] ?? "";
        if (!p.trim())
            continue;
        const pws = p.search(/\S/);
        if (hasSplit(p) || (pws >= minR - 2 && minR >= 12))
            return true;
        if (p.trimEnd().length > gH - 2 && pws < minR - 2)
            return false;
    }
    return false;
}
/** True when a 2-column block is actually a 1-row-per-record key/value table (e.g. Ugedag -> Aktivitet). */
export function isSingleRowKeyValueTable(left, right, res) {
    const [dayRe, bareRe, hdrRe] = res;
    if (right.some((r) => dayRe.test(r)))
        return false;
    const l0 = left.filter(Boolean);
    const head = l0[0] ?? "";
    if (!head)
        return false;
    if (l0.length >= 2 && l0.slice(1).every((x) => bareRe.test(x)))
        return bareRe.test(head) || hdrRe.test(head);
    return (hdrRe.test(head) &&
        l0.length <= 8 &&
        l0
            .slice(1)
            .every((x) => x.length <= 32 && !/[.!?]|\d{1,2}[:.]\d{2}/.test(x)));
}
const CUE_S = "deadline|sidste\\s+frist|frist|tilmelding\\w*|ferie-?registrering\\w*|nødpasning\\w*|tidlig\\s+lukning|tidligt\\s+fri|lukkedag\\w*|aflysning\\w*|aflyst|skole-?hjem\\w*|booking\\w*|deltagerbetaling\\w*|betaling\\w*|indbetaling\\w*|lejrskole\\w*|udflugt\\w*|ekskursion\\w*|skøjtetur\\w*|teatertur\\w*|juletur\\w*|båltur\\w*|skovtur\\w*|juleudflugt\\w*|julehygge\\w*|juleværksted\\w*|juleafslutning\\w*|julefrokost\\w*|luciaoptog\\w*|nissedag\\w*|forældrekaffe\\w*|aflevering\\w*";
const SKIP_S = "hverdag\\w*|faste\\s+(?:regler|aftaler|garderoberåd)|generelle\\s+regler";
const ANC_S = `(?:${UB_START}(?:er|skal|kan|vil|må|har|bliver|får|holder|lukker|slutter|åbner|møder|begynder|starter|afholdes|aflyses|overføres|indbetales|betales|sendes|udfyldes|bekræftes|afleveres|inviterer|tager|kører|går|medbring\\w*|husk|book\\w*|tilmeld\\w*)${UB_END}|(?<![\\p{L}\\d])\\d{1,2}[/.]\\d{1,2}(?![\\p{L}\\d]))`;
const VERB_S = "husk\\w*|medbring\\w*|pak(?:ke|kes|ker)?|skal(?!\\s+blive\\s+hjemme)|bedes|tag(?:e|er)?|hav(?:e|er)?|giv(?:e|er)?|meld(?:e|es|er)?|tilmeld(?:e|es|er)?|afmeld\\w*|betal(?:e|es|er)?|indbetal\\w*|overfør\\w*|aflever(?:e|es|er)?|book(?:e|es|er)?|skriv\\w*|ring\\w*|aflyst|aflyses|udgår|lukket|lukker|ændret|er|har|bliver|får|holder|tager|kører|går|kommer|slutter|starter|åbner|møder|besøg(?:e|er)?|arbejd(?:e|er)?|øv(?:e|er)?|læs(?:e|er)?|leg(?:e|er)?|bag(?:e|er)?|mal(?:e|er)?|klip(?:pe|per)?|spis(?:e|er)?|syng(?:e|er)?|inviter\\w*|samler|fejre\\w*|byttet\\s+rundt|månedsopgave\\w*";
const TOPIC_S = `^(?:ændring(?:er)?\\s+(?:i|af|på|til)|lukkedag\\s+og|tidlig\\s+lukning(?:\\s+(?:før|for)(?:\\s+[\\p{L}\\d.\\s-]{1,28})?)?$|tidligt\\s+fri(?:\\s+(?:før|for)(?:\\s+[\\p{L}\\d.\\s-]{1,28})?)?$|deadline\\s+for|sidste\\s+frist\\s+for|frist\\s+for|tilmelding\\s+(?:til|på|og\\s+samtykke)|ferie-?registrering\\s+(?:og|i|for)|deltagerbetaling$|betaling\\s+(?:for|til)|afgang\\s+og|afrejse\\s+for|mødetid\\s+og|tid\\s+og\\s+mødested|aflevering\\s+af|vinter-\\s+og\\s+båltur)${UB_END}|(?:program,\\s*pakkeliste|pakkeliste\\s+og\\s+(?:betaling|tilmelding|regler)|info\\s+og\\s+pakkeliste)`;
const DANGLE_S = `${UB_START}(?:fra|til|for|af|med|og|eller|i|på|hos|om|ved|den|det|de|en|et)$`;
const [CUE_RE, SKIP_CALL_RE, BODY_ANC_RE, VERB_RE, TOPIC_RE, DANGLE_RE] = [
    w(CUE_S),
    w(SKIP_S),
    u(ANC_S, "i"),
    w(VERB_S),
    u(TOPIC_S, "i"),
    u(DANGLE_S, "i"),
];
const SAL_RE = u(`^(?:kære|hej|hejsa|goddag|velkommen)${UB_END}`, "i");
const WDAY_ANY_RE = w(`${WDAY}|i\\s+dag|i\\s+morgen`);
/** True when a short verbless callout heading immediately precedes its body sentence in the same paragraph. */
export function isCalloutTitleBeforeBody(prev, ln, blocked) {
    if (blocked ||
        prev.length < 6 ||
        prev.length > 65 ||
        /[.!?;]$|·/.test(prev) ||
        isAllCapsHeading(prev))
        return false;
    if (SAL_RE.test(prev) || SKIP_CALL_RE.test(prev) || !CUE_RE.test(prev))
        return false;
    return (/^[A-ZÆØÅ]/.test(ln) &&
        ln.length >= 18 &&
        !SAL_RE.test(ln) &&
        !VERB_RE.test(prev) &&
        BODY_ANC_RE.test(ln));
}
/** Returns true for bare, undated, verbless PDF section/document headings lacking concrete action anchors. */
export function isBareSectionHeadingNoise(s) {
    if (!s || s.length < 6 || s.length > 95 || /[.!?]$/.test(s))
        return false;
    if (s.split(/\r?\n/).length > 2 || SPECIAL_BRING_DAY_RE.test(s))
        return false;
    if (!TOPIC_RE.test(s) || DANGLE_RE.test(s) || VERB_RE.test(s))
        return false;
    const anc = extractExplicitDates(s, "2026-12-01").length > 0 ||
        WDAY_ANY_RE.test(s) ||
        Boolean(findTimeExpression(s)) ||
        Boolean(extractDanishPhone(s) || extractMobilePayBox(s));
    const money = /\d+\s*(?:,-|kr\.?|dkk)|https?:\/\//i.test(s);
    return !anc && !money && s.split(/\s+/).filter(Boolean).length <= 14;
}
const VENUE_RE = /^(?:mødested|sted|adresse|lokation)\s*:\s*\S/i;
const TRIP_S = "skovtur\\w*|udflugt\\w*|juleudflugt\\w*|ekskursion\\w*|lejrskole\\w*|båltur\\w*|snobrød|svømme\\w*|skøjte\\w*|udeskole|besøg\\s+(?:på|ved|hos)";
const TRIP_RE = w(TRIP_S);
const DUAL_DAY_RE = new RegExp(`^(${DD})\\s+(${DD})\\.?$`, "i");
const L_DAY_S = `^(?:mandag|tirsdag|onsdag)\\s+(?:d\\.?\\s*)?\\d{1,2}[/.]\\d{1,2}(?:[/.]\\d{2,4})?\\.?$`;
const R_HDR_S = `^(?:(?:torsdag|fredag|lørdag|søndag)\\s+(?:d\\.?\\s*)?\\d{1,2}[/.]\\d{1,2}(?:[/.]\\d{2,4})?|generelt\\s+om\\s+ugen|lektier(?:\\s+og\\s+(?:husk|info))?|husk)\\.?$`;
const STOP_S = `^(?:til\\s+kalenderen|praktisk\\s+info|herunder\\s+ses|(?:ugedag|fag|programdel|kategori)\\s+\\S)|^\\S[^·•\\n]{1,35}\\s+[·•]\\s+\\d+\\.[A-ZÆØÅ](?:\\s|$)`;
const NOTES_S = `^(.+?[.!?])\\s+((?:Generelt\\s+om\\s+ugen|Lektier(?:\\s+og\\s+(?:Husk|Info))?|Husk(?:\\s+altid)?)${UB_END}.*)$`;
const [L_DAY_RE, R_HDR_RE, STOP_RE, NOTES_RE] = [
    u(L_DAY_S, "i"),
    u(R_HDR_S, "i"),
    u(STOP_S, "i"),
    u(NOTES_S),
];
const SENT_RE = /(?<![A-Za-zÆØÅæøå]\.[A-Za-zÆØÅæøå]|\d)[.!?]\s+(?=[A-ZÆØÅ0-9])/g;
const ABBR_RE = /(?:^|[^\p{L}\d])(?:pga|kl|d|s|ca|evt|fx|nr|kr|bl\.a|f\.eks)$/iu;
const midR = (a, b, al = false, ar = false, nt = false) => [a, b, al, ar, nt];
function midSplit(t, L, R, rStart) {
    const lt = L.o ? /^([a-zæøå][^.!?]*[.!?])\s+(.+)$/u.exec(t) : null;
    if (lt?.[1] && lt[2])
        return midR(lt[1], lt[2], true, R.o && /^[a-zæøå]/u.test(lt[2]));
    for (const m of t.matchAll(/\s(\d{1,2}[:.]\d{2}\s*[-–]\s*\d{1,2}[:.]\d{2}\s+\S)/g)) {
        const i = m.index ?? -1;
        const l = i > 0 ? t.slice(0, i).trim() : "";
        if (l && !/kl\.?$/i.test(l))
            return midR(l, t.slice(i + 1).trim(), L.o && /^[a-zæøå]/u.test(l));
    }
    const ns = NOTES_RE.exec(t);
    if (ns?.[1] && ns[2] && !VENUE_RE.test(ns[1])) {
        const ok = /^(?:generelt|lektier)/i.test(ns[2]) ||
            /^husk(?:\s+altid)?$/i.test(ns[2]) ||
            /pga\.$/i.test(ns[1]);
        if (ok)
            return midR(ns[1], ns[2], L.o && /^[a-zæøå]/u.test(ns[1]), false, true);
    }
    if (!rStart || VENUE_RE.test(t))
        return null;
    for (const m of t.matchAll(SENT_RE)) {
        const i = m.index ?? -1;
        const ok = i >= 8 && !ABBR_RE.test(t.slice(0, i));
        if (ok)
            return midR(t.slice(0, i + 1).trim(), t.slice(i + m[0].length).trim());
    }
    return null;
}
/** Reconstructs 2-column weekly timetables whose multi-space gaps were collapsed before `decolumnizePdfLayout`. */
export function decolumnizeCollapsedWeeklyTable(lines, startIdx, isOpen, isSlot) {
    const hd = DUAL_DAY_RE.exec((lines[startIdx] ?? "").trim());
    if (!hd?.[1] || !hd[2])
        return null;
    const mk = (s) => ({
        ls: [s],
        o: false,
        s: false,
        n: 0,
        e: false,
    });
    const [L, R] = [mk(hd[1].trim()), mk(hd[2].trim())];
    let [rStart, rNotes, endIdx] = [true, false, startIdx];
    const rst = (side, v, h) => {
        side.ls.push("", h);
        Object.assign(side, { o: false, s: false, n: 0, e: false });
        rStart = v;
    };
    const push = (side, x, app = false) => {
        if (app && side.ls.length > 0)
            side.ls[side.ls.length - 1] = `${side.ls.at(-1)} ${x}`;
        else
            side.ls.push(x);
        side.o = isOpen(side.ls.at(-1) ?? "") || !/[.!?:]$/.test(x);
        if (isSlot(x))
            side.s = true;
        if (!app)
            side.n += 1;
        if (TRIP_RE.test(x))
            side.e = true;
    };
    for (let j = startIdx + 1; j < lines.length; j += 1) {
        const t = (lines[j] ?? "").trim();
        if (!t)
            continue;
        const mid = midSplit(t, L, R, rStart);
        const doneNotes = !(lines[j - 1] ?? "").trim() && rNotes && R.n >= 1 && !L.o && !R.o;
        if (STOP_RE.test(t) || (doneNotes && !mid && t.length >= 65))
            break;
        endIdx = j;
        const dual = DUAL_DAY_RE.exec(t);
        if (dual?.[1] && dual[2]) {
            rst(L, true, dual[1].trim());
            rst(R, true, dual[2].trim());
            continue;
        }
        if (L_DAY_RE.test(t)) {
            rst(L, false, t);
            continue;
        }
        if (R_HDR_RE.test(t)) {
            rst(R, true, t);
            rNotes ||= /^(?:generelt|lektier|husk)/i.test(t);
            continue;
        }
        if (mid) {
            push(L, mid[0], mid[2]);
            push(R, mid[1], mid[3]);
            if (mid[4])
                [rNotes, rStart] = [true, true];
            continue;
        }
        const notesLine = rNotes && /^(?:husk|skriv|daglig|lektier)/i.test(t);
        const waitR = rStart && !R.s && L.s && isSlot(nxtTrim(lines, j));
        if (/^(?:[-–]\s*)?\d{1,2}[:.]\d{2}\.?$/.test(t))
            push(L.o ? L : R, t, true);
        else if (R.o && /^Box\s+[A-Z0-9]{4,}/i.test(t))
            push(R, t, true);
        else if (/^[a-zæøå]/u.test(t) && (L.o || R.o))
            push(R.o && !L.o ? R : L, t, true);
        else if (VENUE_RE.test(t))
            push(R.e && !L.e ? R : L, t);
        else if (/god\s+weekend|glædelig\s+jul|godt\s+nytår/i.test(t) || notesLine)
            push(R, t);
        else if (isSlot(t))
            push(rStart && !R.s && (L.s || L.e || L.n > R.n) ? R : L, t);
        else
            push(!rStart || waitR || L.n <= R.n ? L : R, t);
    }
    return { endIdx, left: L.ls, right: R.ls };
}
