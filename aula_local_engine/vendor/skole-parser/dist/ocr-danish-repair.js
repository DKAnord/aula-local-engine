import { UB_END, UB_START, ubRegExp } from "./unicode-boundary.js";
const URL_SPAN_RE = /https?:\/\/\S+/gi;
const toAa = (ch) => (/[ÄÃÀĂÁÂ]/.test(ch) ? "Å" : "å");
const aaWord = (stem, tail = "") => ubRegExp(`${UB_START}(${stem})([äãàăáâ])(${tail})${UB_END}`, "gi");
const BSLASH_OE_STEMS = [
    [
        ubRegExp(String.raw `${UB_START}(f\\[oO]dselsdag\w*|b\\[oO]rn\w*|m\\[oO]d(?:e\w*|er|te?)|sv\\[oO]m\w*|t\\[oO]j\w*|l\\[oO]rdag\w*|s\\[oO]ndag\w*|bes\\[oO]g\w*|f\\[oO]lg\w*|k\\[oO]b\w*|g\\[oO]r\w*|h\\[oO]r\w*|r\\[oO]d\w*|gr\\[oO]n\w*|sk\\[oO]jt\w*|f\\[oO]r(?:st\w*|kl\w*)?|br\\[oO]d\w*|tr\\[oO]j\w*|st\\[oO]vl\w*|sm\\[oO]r\w*|sp\\[oO]rg\w*|l\\[oO]b\w*|t\\[oO]m\w*|k\\[oO]r\w*|s\\[oO]d\w*|h\\[oO]j\w*|sk\\[oO]n\w*|st\\[oO]tt\w*|n\\[oO]d(?:pasning|vendig)?|forældrem\\[oO]de\w*|skiftet\\[oO]j\w*|regnt\\[oO]j\w*|badet\\[oO]j\w*|gummist\\[oO]vl\w*)${UB_END}`, "gi"),
        (m) => m.replace(/\\([oO])/g, (_, ch) => (ch === "O" ? "Ø" : "ø")),
    ],
    [
        ubRegExp(String.raw `${UB_START}(?:\\[oO]velse\w*|\\[oO]nsk(?:e|er)?)${UB_END}`, "gi"),
        (m) => m.replace(/\\([oO])/g, (_, ch) => (ch === "O" ? "Ø" : "ø")),
    ],
];
const BSLASH_B_SPECIFIC = [
    [/([\\|/])ØRN/g, "BØRN"],
    [/([\\|/])Ørn/g, "Børn"],
    [/([\\|/])ørn/g, "børn"],
    [/([\\|/])Ør/g, "Bør"],
    [/([\\|/])ør/g, "bør"],
    [/([\\|/])OX(?=\s|\d|$|[.,!?:])/g, "BOX"],
    [/([\\|/])Ox(?=\s|\d|$|[.,!?:])/g, "Box"],
    [/([\\|/])ox(?=\s|\d|$|[.,!?:])/g, "box"],
    [/mad([\\|/])oks/gi, "madboks"],
    [/fod([\\|/])old/gi, "fodbold"],
    [/hånd([\\|/])old/gi, "håndbold"],
    [/svømme([\\|/])riller/gi, "svømmebriller"],
    [/til([\\|/])age/gi, "tilbage"],
    [/for([\\|/])ered/gi, "forbered"],
    [/skole([\\|/])estyr/gi, "skolebestyr"],
    [/\\O(?=[aeiouyæøåAEIOUYÆØÅ])/g, "B"],
    [/\\O(?=[A-ZÆØÅ]{2,})/g, "B"],
    [
        /(^|[\s(])\\([A-ZÆØÅ])([a-zæøå]{2,})/g,
        (_, pre, c1, rest) => `${pre}B${c1.toLowerCase()}${rest}`,
    ],
    [/\\O(?=[a-zæøå]{2,})/g, "Bo"],
    [/\\o(?=[aeiouyæøårlncmstkgpvdj])/g, "b"],
    [/\\([aeiouyårl])/gi, (_, v) => `b${v}`],
    [/\\O(?=[a-zæøå])/g, "B"],
    [/\\o(?=[A-Za-zæøåÆØÅ])/g, "b"],
];
const DIACRITIC_RULES = [
    [aaWord("p|m|s|g|ogs|bl|gr|sm"), (_, a, c) => `${a}${toAa(c)}`],
    [aaWord("f|g|n|st", "r"), (_, a, c, t) => `${a}${toAa(c)}${t}`],
    [aaWord("b", "de"), (_, a, c, t) => `${a}${toAa(c)}${t}`],
    [aaWord("l", "n(?:e|er)?"), (_, a, c, t) => `${a}${toAa(c)}${t}`],
    [aaWord("p", "ske\\w*"), (_, a, c, t) => `${a}${toAa(c)}${t}`],
    [
        aaWord("(?:skole|børnehave|bonde|lege|bag)g", "rd\\w*"),
        (_, a, c, t) => `${a}${toAa(c)}${t}`,
    ],
    [
        aaWord("b", "l(?:hytte\\w*|mad\\w*|plads\\w*|sted\\w*|fad\\w*|tur\\w*)"),
        (_, a, c, t) => `${a}${toAa(c)}${t}`,
    ],
    [
        ubRegExp(String.raw `${UB_START}(komme\s*/\s*g)([äãàăáâ])${UB_END}`, "gi"),
        (_, a, c) => `${a}${toAa(c)}`,
    ],
    [
        ubRegExp(String.raw `${UB_START}([äãàăáâ])(rs|rgange?|ben[t]?|bner|bne|bning\w*|park\w*|lund\w*|gade\w*|vej\w*|land\w*|mark\w*|sø\w*|dal\w*|skov\w*|havn\w*)${UB_END}`, "gi"),
        (_, c, t) => `${toAa(c)}${t}`,
    ],
    [
        ubRegExp(String.raw `${UB_START}h[äãàăáâ]ndklæde\w*${UB_END}`, "gi"),
        (m) => `${m[0] === "H" ? "H" : "h"}åndklæde${m.slice(9)}`,
    ],
    [
        ubRegExp(`${UB_START}h[äãàăáâ]nd${UB_END}`, "gi"),
        (m) => `${m[0] === "H" ? "H" : "h"}ånd`,
    ],
    [ubRegExp(`${UB_START}([Hh])[äãàăáâ]ndværk${UB_END}`, "g"), "$1åndværk"],
    [
        ubRegExp(String.raw `${UB_START}börn\w*${UB_END}`, "gi"),
        (m) => `${m[0] === "B" ? "B" : "b"}ørn${m.slice(4)}`,
    ],
    [
        ubRegExp(String.raw `${UB_START}(regnt|skiftet|badet|tr)öj\w*${UB_END}`, "gi"),
        (m) => m.replace(/ö/g, "ø").replace(/Ö/g, "Ø"),
    ],
    [
        ubRegExp(String.raw `${UB_START}tröje\w*${UB_END}`, "gi"),
        (m) => m.replace(/ö/g, "ø"),
    ],
    [
        ubRegExp(String.raw `${UB_START}svömning\w*${UB_END}`, "gi"),
        (m) => m.replace(/ö/g, "ø"),
    ],
    [
        ubRegExp(String.raw `${UB_START}gummistövler\w*${UB_END}`, "gi"),
        (m) => m.replace(/ö/g, "ø"),
    ],
];
const ubTerm = (pattern, flags = "gi") => ubRegExp(`${UB_START}${pattern}${UB_END}`, flags);
const matchCase = (raw, target) => {
    if (raw === raw.toUpperCase() && /[A-ZÆØÅ]/.test(raw)) {
        return target.toUpperCase();
    }
    return /^[A-ZÆØÅ]/.test(raw)
        ? target.charAt(0).toUpperCase() + target.slice(1)
        : target.toLowerCase();
};
const asciiWordRule = (pattern, target) => [
    ubTerm(pattern),
    (m, s = "") => `${matchCase(m, target)}${typeof s === "string" ? s : ""}`,
];
const FOLD_AND_DROPPED_LETTER_RULES = [
    [
        ubTerm(String.raw `mad\s+pakke(r|n)?`),
        (m, s = "") => `${m[0] === "M" ? "M" : "m"}adpakke${s}`,
    ],
    [
        ubTerm(String.raw `skifte\s+tøj`),
        (m) => `${m[0] === "S" ? "S" : "s"}kiftetøj`,
    ],
    [
        ubTerm(String.raw `gummi\s+støvler`),
        (m) => `${m[0] === "G" ? "G" : "g"}ummistøvler`,
    ],
    [
        ubTerm(String.raw `svøm\s+ning`),
        (m) => `${m[0] === "S" ? "S" : "s"}vømning`,
    ],
    [
        ubTerm(String.raw `til\s+meld\s+ing`),
        (m) => `${m[0] === "T" ? "T" : "t"}ilmelding`,
    ],
    [
        ubTerm(String.raw `forældre\s+møde(r|t)?`),
        (m, s = "") => `${m[0] === "F" ? "F" : "f"}orældremøde${s}`,
    ],
    [
        ubTerm(String.raw `lejr\s+skole(n)?`),
        (m, s = "") => `${m[0] === "L" ? "L" : "l"}ejrskole${s}`,
    ],
    [
        ubTerm(String.raw `efter\s+middag(en)?`),
        (m, s = "") => `${m[0] === "E" ? "E" : "e"}ftermiddag${s}`,
    ],
    [
        ubTerm(String.raw `drikke\s+dunk(e|en)?`),
        (m, s = "") => `${m[0] === "D" ? "D" : "d"}rikkedunk${s}`,
    ],
    [
        ubTerm(String.raw `biblio\s+tek(et)?`),
        (m, s = "") => `${m[0] === "B" ? "B" : "b"}ibliotek${s}`,
    ],
    [
        ubTerm(String.raw `samtale\s+tid(er|erne)?`),
        (m, s = "") => `${m[0] === "S" ? "S" : "s"}amtaletid${s}`,
    ],
    [
        ubTerm(String.raw `ind\s+betaling`),
        (m) => `${m[0] === "I" ? "I" : "i"}ndbetaling`,
    ],
    [ubTerm("gummistvler"), (m) => `${m[0] === "G" ? "G" : "g"}ummistøvler`],
    [
        ubTerm("forældremde(r|t)?"),
        (m, s = "") => `${m[0] === "F" ? "F" : "f"}orældremøde${s}`,
    ],
    [ubTerm("svmnin(?:g)?"), (m) => `${m[0] === "S" ? "S" : "s"}vømning`],
    [ubTerm("svmmebriller"), (m) => matchCase(m, "svømmebriller")],
    [ubTerm("tilmeldin"), (m) => `${m[0] === "T" ? "T" : "t"}ilmelding`],
    [ubTerm("madpakk"), (m) => `${m[0] === "M" ? "M" : "m"}adpakke`],
    [ubTerm("drikkdunk"), (m) => matchCase(m, "drikkedunk")],
    [ubTerm("skiftetj"), (m) => `${m[0] === "S" ? "S" : "s"}kiftetøj`],
    [ubTerm("regntj"), (m) => `${m[0] === "R" ? "R" : "r"}egntøj`],
    [ubTerm("badetj"), (m) => `${m[0] === "B" ? "B" : "b"}adetøj`],
    [ubTerm("(?:håndklæd|hndklæde)"), (m) => matchCase(m, "håndklæde")],
    [ubTerm("Lnte", "g"), "Lånte"],
    [ubTerm("betalin"), (m) => `${m[0] === "B" ? "B" : "b"}etaling`],
    [ubTerm("aflyt"), (m) => `${m[0] === "A" ? "A" : "a"}flyst`],
    [ubTerm("(manda|tirsda|onsda|torsda|freda|lørda|sønda)"), (m) => `${m}g`],
    [ubTerm("skol"), (m) => matchCase(m, "skolen")],
    [ubTerm("senst"), (m) => matchCase(m, "senest")],
    [ubTerm("medbrin"), (m) => matchCase(m, "medbring")],
    [ubTerm("inviters"), (m) => matchCase(m, "inviteres")],
    [ubTerm("venlist"), (m) => matchCase(m, "venligst")],
    [
        ubRegExp(String.raw `${UB_START}(?:hus|huk)(?=\s+(?:at|regn|mad|skifte|bade|drikke|gummi|sko|tøj))`, "gi"),
        (m) => `${m[0] === "H" ? "H" : "h"}usk`,
    ],
    [
        ubRegExp(String.raw `${UB_START}usk(?=\s+(?:at|regn|mad|skifte|bade|drikke|gummi|sko|tøj))`, "gi"),
        "Husk",
    ],
    [
        ubRegExp(String.raw `${UB_START}p(?=\s+(?:lejrskole|tur|fredag|mandag|tirsdag|onsdag|torsdag|skolen))`, "g"),
        "på",
    ],
    [
        ubTerm(String.raw `kl\s+(\d{2})(\d{2})`),
        (m, hh, mm) => Number(hh) <= 23 && Number(mm) <= 59 ? `kl. ${hh}:${mm}` : m,
    ],
    [
        ubTerm("fodselsdag(\\w*)"),
        (m, s = "") => `${matchCase(m, "fødselsdag").slice(0, 10)}${s}`,
    ],
    [
        ubTerm("k(?:ce|e)rlig(\\w*)"),
        (m, s = "") => `${m[0] === "K" ? "K" : "k"}ærlig${s}`,
    ],
    [ubTerm("bornene"), (m) => `${m[0] === "B" ? "B" : "b"}ørnene`],
    asciiWordRule("aendring(en|er|erne)?", "ændring"),
    asciiWordRule("modetid(en|er|erne)?", "mødetid"),
    asciiWordRule("skojt(\\w*)", "skøjt"),
    asciiWordRule("skejte(hal\\w*|bane\\w*|dag\\w*|tur\\w*|r)?", "skøjte"),
    [
        ubRegExp(String.raw `(${UB_START}(?:d\.?|den)\s*\d{1,2}\s*\/)[lI](?=\s|$|[.,!?:])`, "gi"),
        "$11",
    ],
    asciiWordRule("svoemning(en)?", "svømning"),
    asciiWordRule("idraet(ten|støj)?", "idræt"),
    asciiWordRule("toej(et)?", "tøj"),
    asciiWordRule("gummistoevler(ne)?", "gummistøvler"),
    asciiWordRule("boernene", "børnene"),
    asciiWordRule("foraeldre(ne)?", "forældre"),
    asciiWordRule("moedes", "mødes"),
    asciiWordRule("af1ever(e|er|es|ing)?", "aflever"),
    [
        ubRegExp(String.raw `(${UB_START}(?:invitation|inviterer|fødselsdag|fylder|gaveønske\w*)[^\n.!?]{0,40}\d{1,2}\s+)(ar)(s?${UB_END})`, "gi"),
        (_, pre, ar, tail) => `${pre}${ar === "AR" ? "ÅR" : "år"}${tail}`,
    ],
];
function applyRuleList(raw, rules) {
    let out = raw;
    for (const [re, rep] of rules) {
        out = typeof rep === "string" ? out.replace(re, rep) : out.replace(re, rep);
    }
    return out;
}
const SALUTATION_KERNING_RULES = [
    [/(^|\n)([ \t]*(?:[-*•]\s*)?)([Kk])\s+(ære)(?=\s|[.,!:]|$)/g, "$1$2$3$4"],
    [/(^|\n)([ \t]*(?:[-*•]\s*)?)([Kk]æ)\s+(re)(?=\s|[.,!:]|$)/g, "$1$2$3$4"],
    [
        /(^|\n)([ \t]*(?:[-*•]\s*)?)([Hh])\s+(ej(?:sa)?)(?=\s|[.,!:]|$)/g,
        "$1$2$3$4",
    ],
    [
        /(^|\n)([ \t]*(?:[-*•]\s*)?)([Vv]el)\s+(kommen)(?=\s|[.,!:]|$)/g,
        "$1$2$3$4",
    ],
    [
        /(?<=^|[\s([{"'–—-])([B-HJ-Z])\s+([æøå][a-zæøå]{2,})(?![\p{L}\d_])/gu,
        "$1$2",
    ],
];
/** Joins leading OCR kerning splits inside Danish salutations (e.g. `K ære forældre` -> `Kære forældre`). */
export function normalizeSalutationKerning(text) {
    if (!text)
        return "";
    let out = text;
    for (const [re, rep] of SALUTATION_KERNING_RULES) {
        out = out.replace(re, rep);
    }
    return out;
}
function repairSegment(seg) {
    let out = normalizeSalutationKerning(seg);
    if (out.includes("\\") || out.includes("|o") || out.includes("/o")) {
        out = applyRuleList(out, BSLASH_OE_STEMS);
        out = applyRuleList(out, BSLASH_B_SPECIFIC);
    }
    out = applyRuleList(out, DIACRITIC_RULES);
    return applyRuleList(out, FOLD_AND_DROPPED_LETTER_RULES);
}
/** Repairs Danish OCR diacritics, `\o` -> `ø`/`b` artifacts, fold splits, and dropped letters outside URLs. */
export function fixDanishOcrDiacritics(text) {
    if (!text)
        return "";
    let out = "";
    let cursor = 0;
    for (const m of text.matchAll(URL_SPAN_RE)) {
        const idx = m.index ?? 0;
        if (idx > cursor)
            out += repairSegment(text.slice(cursor, idx));
        out += m[0];
        cursor = idx + m[0].length;
    }
    if (cursor < text.length)
        out += repairSegment(text.slice(cursor));
    return out;
}
