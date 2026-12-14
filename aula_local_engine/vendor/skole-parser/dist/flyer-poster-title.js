import { isBarePhotoHeaderLine } from "./noise-filters.js";
import { isAllCapsHeading, normalizePosterCase } from "./ocr-clean.js";
import { normalizeSalutationKerning } from "./ocr-danish-repair.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
export const INVITATION_FLYER_CUE_RE = wordWrap("inviterer(?:\\s+til)?|invitation|indbydelse|indbydes|velkommen\\s+til(?!\\s+at(?![\\p{L}\\d_]))|f[øo]dselsdag|foedselsdag|havefest|julehygge|juleklip\\w*|julefrokost|julemarked\\w*|adventshygge\\w*|vinterfest\\w*|nytårsopstart\\w*|klassearrangement\\w*|skolefest|klassefest|sommerfest|forældrefest|forældrekaffe|bedsteforældredag|lucia(?:optog)?|fastelavn|fællesspisning");
const MONTH_NAME_ALT = "januar|jan|februar|feb|marts|mar|april|apr|maj|juni|jun|juli|jul|august|aug|september|sept|sep|oktober|okt|november|nov|december|dec";
const DATE_TIME_PLACE_LINE_RE = ubRegExp(String.raw `^(?:(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|lordag|søndag|sondag)${UB_END}(?:\s+(?:den|d\.?))?(?:\s*\||(?:\s+\d{1,2}(?:[/.]\d{1,2}|\.?\s+(?:${MONTH_NAME_ALT})))|$)|(?:d\.?\s*\d{1,2}(?:[/.]\d{1,2}|\.?\s+(?:${MONTH_NAME_ALT}))|dato\s*:|kl\.?\s*\d|mødested\s*:|sted\s*:|adresse\s*:|lokation\s*:|s\.?\s*u\.?${UB_END}|svar\s+udbedes${UB_END}|[-*•]\s+|(?:[Ii]|[Pp]å)\s+(?:klassen|skolegården|aulaen|gymnastiksalen|svømmehallen|skøjtehallen|skøjtebanen|ishallen|biblioteket|børnehaven|vuggestuen|SFO'?en|hallen|kantinen|bevægelsesrummet)${UB_END})|^(?:[A-ZÆØÅa-zæøå]+(?:vej|gade|toft|vænge|bakke|park|plads|torv|all[eé]|stræde|sti)\w*\s+\d+))`, "i");
const BODY_SENTENCE_START_RE = ubRegExp(String.raw `^(?:Vi\s+(?:skal|sørger|glæder|håber|serverer|mødes|starter|har)|Alle\s+(?:bedes|er|skal)|Der\s+(?:vil|bliver|serveres|er)|Husk${UB_END}|Medbring${UB_END}|Det\s+(?:bliver|foregår|koster)|Du\s+bedes|I\s+(?:bedes|er)|Tilmelding${UB_END}|Bemærk${UB_END}|Pris${UB_END})`, "");
const SIGN_OFF_LINE_RE = ubRegExp(String.raw `^(?:(?:mange|de\s+bedste)\s+hilsner|(?:kærlig|venlig)\s+hilsen|hilsner|hilsen|mvh${UB_END}|kh${UB_END}|dbh${UB_END})`, "i");
const DANGLING_LINE_END_RE = /(?:^|\s)(?:til|for|af|med|og|eller|i|på|hos|om|fra|ved|en|et|den|det|de|min|mit|mine|din|dit|jeres|vores|deres)$/i;
const BRING_HINT_RE = ubRegExp(String.raw `${UB_START}(?:alle\s+(?:bedes|skal)\s+medbring(?:e)?|medbring(?:e)?(?:\s+(?:gerne|da|evt\.?|blot))?|husk\s+(?:at\s+)?medbring(?:e)?)\s+(?:(?:deres|jeres|din|dit)\s+)?([^.!?\n–—-]+?)(?=\s*(?:[-–—]|\.|!|\?|$|${UB_START}som\s+|${UB_START}til\s+(?:maks\.?|max\.?|højst|op\s+til|ca\.?|omkring|mellem|\d)|${UB_START}vi\s+(?:har|sørger|serverer)${UB_END}|${UB_START}der\s+er${UB_END}))`, "gi");
const NEG_BEFORE_BRING_RE = wordWrap("ikke|behøver|slipper|ingen|intet|ingenting");
const NON_ITEM_BRING_RE = ubRegExp(`^(?:ikke|intet|ingenting|noget)${UB_END}|${wordWrap("godt\\s+humør|julehumør|stort\\s+smil").source}`, "i");
const INVITE_BANNER_LEAD_RE = ubRegExp(String.raw `^(?:vi\s+inviterer|du\s+inviteres|alle\s+inviteres)${UB_END}`, "i");
const INVITE_ORG_RE = ubRegExp(`^(?:trivselsgruppe|forældreråd|bestyrelse|klasse|skole)${UB_END}`, "i");
const INVITE_DIRECT_RE = ubRegExp(String.raw `^.+?${UB_START}inviterer\s+til\s+(.+)$`, "i");
const INVITE_WHO_RE = ubRegExp(String.raw `^.+?${UB_START}inviterer\s+\S+.*${UB_START}til\s+(.+)$`, "i");
const ALL_CAPS_MEDBRING_COLON_RE = ubRegExp(String.raw `^(.+?)${UB_START}medbring\s*:\s*(.+)$`, "i");
const ALL_CAPS_MEDBRING_SPACE_RE = ubRegExp(String.raw `^(.+?)${UB_START}medbring\s+(.+)$`, "i");
export const LEADING_DECORATIVE_EMOJI_RE = /^(?:(?:\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}]|\uFE0E|\uFE0F|\u200D)+[\s:·\-–]*)+/u;
const INVITE_BOILERPLATE_LEAD_RE = /^(?:vi\s+vil\s+(?:meget\s+)?gerne\s+invitere\s+(?:(?:alle\s+)?forældre\s+)?til\s+|hermed\s+invitation\s+til\s+)/i;
/** Strips leading decorative emojis and boilerplate invitation openers when normalizing titles. */
export function stripLeadingEmojiAndInviteBoilerplate(raw) {
    const noEmoji = raw.replace(LEADING_DECORATIVE_EMOJI_RE, "").trim();
    const noBoilerplate = noEmoji
        .replace(INVITE_BOILERPLATE_LEAD_RE, "")
        .replace(LEADING_DECORATIVE_EMOJI_RE, "")
        .trim();
    if (!noBoilerplate || noBoilerplate === raw)
        return raw;
    return noBoilerplate.charAt(0).toUpperCase() + noBoilerplate.slice(1);
}
const BDAY_SENDER_STOP_RE = /^(?:alle|os|mig|vi|mor|far|familien|skolen|klassen|børnehaven|sfo|kl|til|for|på|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|januar|februar|marts|april|maj|juni|juli|august|september|oktober|november|december)$/i;
/** Extracts a birthday sender name from sign-off lines (`Mange hilsner Kasper` / `Fra Kasper`). */
export function extractBirthdaySender(segment) {
    let signOffSender;
    let fraSender;
    const re = /(?:^|[\s,])((?:(?:mange|de\s+bedste)\s+hilsner|(?:kærlig|venlig)\s+hilsen|hilsner|hilsen)(?:\s+fra)?|mvh|kh|dbh|fra)\s*[:.,-]?\s+([A-ZÆØÅa-zæøå]{2,25})(?=$|[\s.,!])/gi;
    for (const m of segment.matchAll(re)) {
        const kw = (m[1] ?? "").toLowerCase();
        const name = m[2] ?? "";
        if (!/^[A-ZÆØÅ][a-zæøå]{1,24}$/.test(name) ||
            BDAY_SENDER_STOP_RE.test(name))
            continue;
        const afterIdx = (m.index ?? 0) + m[0].length;
        if (/^\s*\d/.test(segment.slice(afterIdx, afterIdx + 4)))
            continue;
        if (kw === "fra") {
            if (m.index === 0 || m[0].startsWith("\n"))
                fraSender = name;
        }
        else {
            signOffSender = name;
        }
    }
    return signOffSender ?? fraSender;
}
const SENTENCE_ABBR_TAIL_RE = ubRegExp(String.raw `${UB_START}(?:kr|ca|evt|maks|max|d|kl)\.$`, "i");
function firstMedbringClause(raw) {
    const clean = raw.replace(/\s+/g, " ").trim();
    for (const m of clean.matchAll(/([.!?])\s+(?=[A-ZÆØÅ])/g)) {
        const idx = m.index ?? -1;
        if (idx <= 0)
            continue;
        if (m[1] === "." && SENTENCE_ABBR_TAIL_RE.test(clean.slice(0, idx + 1))) {
            continue;
        }
        const head = clean.slice(0, idx + 1).trim();
        if (head.length >= 8)
            return head;
    }
    return clean;
}
function upperLetterStats(text) {
    const letters = text.match(/[A-Za-zÆØÅæøå]/g) ?? [];
    if (letters.length === 0)
        return { total: 0, ratio: 0 };
    const upper = letters.filter((c) => /[A-ZÆØÅ]/.test(c)).length;
    return { total: letters.length, ratio: upper / letters.length };
}
/** Extracts a clean `Medbring: ...` title from single-line ALL-CAPS poster OCR banners. */
export function extractAllCapsPosterMedbringTitle(segment, snapTitle) {
    const trimmed = segment.trim();
    if (!trimmed || /\r?\n/.test(trimmed))
        return null;
    const colonMatch = ALL_CAPS_MEDBRING_COLON_RE.exec(trimmed);
    const match = colonMatch ?? ALL_CAPS_MEDBRING_SPACE_RE.exec(trimmed);
    if (!match?.[1] || !match[2])
        return null;
    const prefixStats = upperLetterStats(match[1]);
    const minPrefixLetters = colonMatch ? 6 : 12;
    if (prefixStats.total < minPrefixLetters || prefixStats.ratio < 0.75) {
        return null;
    }
    const clause = firstMedbringClause(match[2])
        .replace(/[.!:]+$/, "")
        .trim();
    if (clause.length < 3)
        return null;
    const tailStats = upperLetterStats(clause);
    let normalizedTail = clause;
    if (tailStats.total >= 6 && tailStats.ratio >= 0.75) {
        const norm = normalizePosterCase(clause);
        normalizedTail = /^SFO(?![a-zæøå])/i.test(norm)
            ? norm
            : norm.charAt(0).toLowerCase() + norm.slice(1);
    }
    return snapTitle(`Medbring: ${normalizedTail}`, 60);
}
/** Joins soft OCR line wraps inside invitation headlines and sentences while keeping field/date breaks intact. */
export function joinSoftPosterLineWraps(text) {
    const lines = normalizeSalutationKerning(text)
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
    const out = [];
    for (const line of lines) {
        const prev = out[out.length - 1];
        if (!prev) {
            out.push(line);
            continue;
        }
        const hardBreak = /[.!?:]$/.test(prev) ||
            /[|¦│┃]/.test(prev) ||
            /[|¦│┃]/.test(line) ||
            DATE_TIME_PLACE_LINE_RE.test(prev) ||
            DATE_TIME_PLACE_LINE_RE.test(line) ||
            /^(?:kære\s|sæt\s+kryds)/i.test(line) ||
            SIGN_OFF_LINE_RE.test(line);
        const shouldJoin = !hardBreak &&
            (DANGLING_LINE_END_RE.test(prev) ||
                (/^[a-zæøå]/.test(line) && !BODY_SENTENCE_START_RE.test(line)) ||
                (isAllCapsHeading(prev) &&
                    isAllCapsHeading(line) &&
                    !BODY_SENTENCE_START_RE.test(line)));
        if (shouldJoin)
            out[out.length - 1] = `${prev} ${line}`;
        else
            out.push(line);
    }
    return out.join("\n");
}
function extractBringHint(joinedText) {
    for (const m of joinedText.matchAll(BRING_HINT_RE)) {
        const idx = m.index ?? 0;
        const before = joinedText.slice(Math.max(0, idx - 24), idx);
        const beforeLong = joinedText.slice(Math.max(0, idx - 48), idx);
        const item = (m[1] ?? "").replace(/\s+/g, " ").trim();
        if (!item || item.length < 3 || item.length > 36)
            continue;
        if (NEG_BEFORE_BRING_RE.test(before) || NON_ITEM_BRING_RE.test(item))
            continue;
        const lowerItem = item.charAt(0).toLowerCase() + item.slice(1);
        if (/pakkeleg/i.test(beforeLong) &&
            !/pakkeleg/i.test(lowerItem) &&
            lowerItem.length <= 20) {
            return `${lowerItem} til pakkeleg`;
        }
        return lowerItem;
    }
    return null;
}
/** Builds a clean human event title (plus concise bring hint when present) for invitation/poster blocks. */
export function buildInvitationPosterTitle(segment, snapTitle) {
    if (!INVITATION_FLYER_CUE_RE.test(segment))
        return null;
    const joined = joinSoftPosterLineWraps(segment);
    const lines = joined
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => {
        const bare = l.replace(LEADING_DECORATIVE_EMOJI_RE, "").trim();
        return (bare.length > 2 &&
            !isBarePhotoHeaderLine(bare) &&
            !DATE_TIME_PLACE_LINE_RE.test(bare) &&
            !SIGN_OFF_LINE_RE.test(bare) &&
            !/^(?:kære\s|sæt\s+kryds)/i.test(bare) &&
            !(BODY_SENTENCE_START_RE.test(bare) && !INVITATION_FLYER_CUE_RE.test(l)));
    });
    const [firstLine = "", secondLine = ""] = lines;
    const hasPosterBanner = lines.length >= 2 &&
        INVITE_BANNER_LEAD_RE.test(secondLine) &&
        !INVITE_ORG_RE.test(firstLine) &&
        !/\d{1,2}\.\s*[a-zæøå]/i.test(firstLine);
    const rawHeadline = hasPosterBanner
        ? firstLine
        : (lines.find((l) => INVITATION_FLYER_CUE_RE.test(l)) ?? lines[0]);
    if (!rawHeadline)
        return null;
    let headline = normalizePosterCase(stripLeadingEmojiAndInviteBoilerplate(rawHeadline
        .replace(/\s+/g, " ")
        .replace(/[.!:]+$/, "")
        .trim()));
    const inviteDirect = INVITE_DIRECT_RE.exec(headline);
    if (inviteDirect?.[1]) {
        headline = normalizePosterCase(stripLeadingEmojiAndInviteBoilerplate(inviteDirect[1].trim()));
    }
    const bringHint = extractBringHint(joined);
    if (bringHint && !headline.toLowerCase().includes(bringHint.slice(0, 8))) {
        const inviteWho = INVITE_WHO_RE.exec(headline);
        if (inviteWho?.[1] && headline.length + bringHint.length + 12 > 60) {
            headline = normalizePosterCase(inviteWho[1].trim());
        }
        else if (headline.length + bringHint.length + 12 > 60) {
            headline = headline
                .replace(/^(?:invitation|velkommen)\s+til\s+/i, "")
                .trim();
            headline = headline.charAt(0).toUpperCase() + headline.slice(1);
        }
        return snapTitle(`${headline} – medbring ${bringHint}`, 60);
    }
    return snapTitle(headline, 60);
}
/** Drops undated, dataless items that merely echo the subject/title line when stronger items exist. */
export function filterSubjectHintEchoItems(items, subjectHint) {
    const hintKey = subjectHint?.trim().toLowerCase();
    if (!hintKey || items.length <= 1)
        return items;
    const nonEcho = items.filter((item) => !(item.date === null &&
        item.deadline === null &&
        item.time_place === null &&
        item.rsvp_or_pay === null &&
        item.quote?.trim().toLowerCase() === hintKey));
    return nonEcho.length > 0 ? nonEcho : items;
}
