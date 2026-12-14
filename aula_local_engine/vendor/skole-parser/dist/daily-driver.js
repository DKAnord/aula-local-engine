import { extractExplicitDates } from "./danish-date.js";
import { LEAD_DAYS_BY_TYPE } from "./post-layer.js";
import { hashContent } from "./pre-layer.js";
import { BIBLIOTEK_SUBJECT_RE, GEAR_RULE_SEEDS, isCancelledTimetableLesson, NON_PE_MOVEMENT_RE, PE_SUBJECT_RE, } from "./skema-rules.js";
import { isDateSuppressedForLesson, isRuleCoveredOrCancelled, } from "./skema-suppression.js";
import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
export { parseLessonSlotMinutes, } from "./excursion-guards.js";
export { classifyAudienceStream, resolveActionCompletionKind, } from "./skema-rules.js";
function buildGearRules(origin) {
    return GEAR_RULE_SEEDS.map(([id, subjectRe, keywordRe, titleCore, topic]) => ({
        id,
        subjectRe,
        keywordRe,
        title: `${titleCore} (fra ${origin})`,
        quote: origin === "ugeplan"
            ? `Ugeplanen nævner ${topic} — tilføjet automatisk som påmindelse.`
            : `Skoleskemaet viser ${topic} — tilføjet automatisk som sikkerhedsnet.`,
    }));
}
export const TIMETABLE_GEAR_RULES = buildGearRules("skema");
export const UGEPLAN_GEAR_RULES = buildGearRules("ugeplan");
const UGEPLAN_DAY_HEADER_RE = /^(?:mandag|tirsdag|onsdag|torsdag|fredag)\s+(?:d\.?\s*)?\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?\.?\s*:?\s*$/i;
const UGEPLAN_TOP_RESET_RE = /^(?:\d{4}-\d{2}-\d{2}(?:\s+kl\.?\s*\d{1,2}[:.]\d{2}(?:\s*[-–]\s*\d{1,2}[:.]\d{2})?)?\s*·\s*)?(?:generelt\s+om\s+ugen|til\s+kalenderen|klassens\s+kalender)\s*:?\s*$/i;
const UGEPLAN_ISO_SECTION_RE = /^(\d{4}-\d{2}-\d{2})(?:\s+kl\.?\s*\d{1,2}[:.]\d{2}(?:\s*[-–]\s*\d{1,2}[:.]\d{2})?)?\s*·\s*(.+)$/;
const UGEPLAN_SLOT_RE = /^\s*\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}\s+(.+)$/;
const UGEPLAN_GEAR_SUBJECT_RE = wordWrap("idræt\\w*|idr|gymnastik|svøm\\w*|udeskole\\w*|bibliotek\\w*|mini-?bib\\w*|plc|pædagogisk\\s+læringscenter|skolebibliotek\\w*|bib");
const UGEPLAN_GEAR_NEG_RE = ubRegExp(String.raw `${UB_START}(?:ingen|aflyst|ikke)\s+`, "i");
const UGEPLAN_PROSE_LEAD_RE = ubRegExp(String.raw `^(?:husk|vi\s+|eleverne\s+|børnene\s+|på\s+|i\s+dag|skal\s+|ingen\s+|ikke\s+|(?:mandag|tirsdag|onsdag|torsdag|fredag)${UB_END}|har\s+man${UB_END}|der\s+er${UB_END}|medbring${UB_END})`, "i");
const SWIM_OR_UDESKOLE_RE = wordWrap("svøm\\w*|udeskole\\w*");
function isMovementOnlySubject(subject) {
    return (NON_PE_MOVEMENT_RE.test(subject) &&
        !PE_SUBJECT_RE.test(subject) &&
        !SWIM_OR_UDESKOLE_RE.test(subject) &&
        !BIBLIOTEK_SUBJECT_RE.test(subject));
}
/** Extracts structured TimetableLesson entries from ugeplan day-schedule blocks (e.g. "Mandag 30/11\n08:00-08:45 Idræt"). */
export function extractUgeplanTimetableLessons(rawText, anchorTodayIso, child, sourceDocId) {
    const lessons = [];
    let currentDate = null;
    const pushIfGear = (subject, isPlain = false) => {
        if (!currentDate ||
            (isPlain &&
                (subject.length > 60 || UGEPLAN_PROSE_LEAD_RE.test(subject))) ||
            !UGEPLAN_GEAR_SUBJECT_RE.test(subject) ||
            UGEPLAN_GEAR_NEG_RE.test(subject) ||
            isMovementOnlySubject(subject)) {
            return;
        }
        lessons.push({
            ...(child ? { child } : {}),
            date: currentDate,
            subject,
            ...(sourceDocId ? { sourceDocId } : {}),
        });
    };
    for (const rawLine of rawText.split(/\r?\n/)) {
        const trimmed = rawLine.trim();
        if (!trimmed)
            continue;
        if (UGEPLAN_TOP_RESET_RE.test(trimmed)) {
            currentDate = null;
            continue;
        }
        if (UGEPLAN_DAY_HEADER_RE.test(trimmed)) {
            currentDate = extractExplicitDates(trimmed, anchorTodayIso)[0] ?? null;
            continue;
        }
        const isoMatch = UGEPLAN_ISO_SECTION_RE.exec(trimmed);
        if (isoMatch?.[1] && isoMatch[2]) {
            currentDate = isoMatch[1];
            pushIfGear(isoMatch[2].trim());
            continue;
        }
        if (!currentDate)
            continue;
        const slotMatch = UGEPLAN_SLOT_RE.exec(trimmed);
        const subjectCandidate = slotMatch?.[1]?.trim();
        if (subjectCandidate) {
            pushIfGear(subjectCandidate);
            continue;
        }
        pushIfGear(trimmed, true);
    }
    return lessons;
}
const DEFAULT_NOISY_PRESENCE_STATES = new Set([
    "",
    "unknown",
    "unavailable",
    "ikke_kommet",
    "ikke kommet",
    "ferie_overnight",
]);
const DEFAULT_CHECKED_OUT_STATES = new Set([
    "hentet",
    "tjekket_ud",
    "tjekket ud",
    "checked_out",
    "fri_efter_skole",
    "gået",
    "gaaet",
    "gået selv",
    "gået_selv",
    "gaaet selv",
    "gaaet_selv",
]);
function toNormalizedStateSet(states) {
    return new Set(Array.from(states, (s) => s.trim().toLowerCase()));
}
/**
 * Adds deterministic gear reminders from native school timetables or ugeplan slots
 * unless existing actions, excursions, cancellations, days off, or theme weeks suppress them.
 */
export function deriveTimetableGearFallbacks(lessons, existingActions, options) {
    const out = [];
    const seenKeys = new Set();
    const orderedLessons = options?.gearRules
        ? lessons
        : [
            ...lessons.filter((l) => Boolean(l.sourceDocId)),
            ...lessons.filter((l) => !l.sourceDocId),
        ];
    for (const lesson of orderedLessons) {
        if (isCancelledTimetableLesson(lesson) ||
            isDateSuppressedForLesson(lesson, lessons, existingActions, options)) {
            continue;
        }
        const fromUgeplan = !options?.gearRules &&
            (Boolean(lesson.sourceDocId) || options?.source === "prose");
        const rules = options?.gearRules ??
            (fromUgeplan ? UGEPLAN_GEAR_RULES : TIMETABLE_GEAR_RULES);
        const itemSource = options?.source ?? (fromUgeplan ? "prose" : "timetable");
        for (const rule of rules) {
            if (rule.id === "idraet" &&
                NON_PE_MOVEMENT_RE.test(lesson.subject) &&
                !PE_SUBJECT_RE.test(lesson.subject)) {
                continue;
            }
            if (!rule.subjectRe.test(lesson.subject))
                continue;
            const dedupeKey = `${lesson.child ?? ""}|${lesson.date}|${options?.gearRules ? rule.title : rule.id}`;
            if (seenKeys.has(dedupeKey))
                continue;
            if (isRuleCoveredOrCancelled(lesson, rule, existingActions, options)) {
                continue;
            }
            seenKeys.add(dedupeKey);
            const item = {
                id: hashContent(`${lesson.child ?? ""}|${lesson.date}|${rule.title}`),
                source: itemSource,
                date: lesson.date,
                deadline: null,
                type: "husk",
                title: rule.title,
                timePlace: lesson.note ?? null,
                rsvpPhone: null,
                mobilePayBox: null,
                amountDkk: null,
                url: null,
                quote: rule.quote,
                prepLeadDays: LEAD_DAYS_BY_TYPE.husk,
                smsRsvpHref: null,
            };
            if (lesson.child)
                item.child = lesson.child;
            out.push(item);
        }
    }
    return out;
}
/**
 * Flips daily prep view to tomorrow once kids are picked up / checked out
 * or during the family's evening window, ignoring noisy rollover states.
 */
export function shouldFlipToTomorrow(input) {
    const noisyStates = input.noisyPresenceStates !== undefined
        ? toNormalizedStateSet(input.noisyPresenceStates)
        : DEFAULT_NOISY_PRESENCE_STATES;
    const checkedOutStates = input.checkedOutStates !== undefined
        ? toNormalizedStateSet(input.checkedOutStates)
        : DEFAULT_CHECKED_OUT_STATES;
    const normalized = (input.presenceState ?? "").trim().toLowerCase();
    if (!noisyStates.has(normalized) && checkedOutStates.has(normalized)) {
        return { showTomorrow: true, reason: "picked_up" };
    }
    if (input.isEveningWindow) {
        return { showTomorrow: true, reason: "evening" };
    }
    return { showTomorrow: false, reason: "today" };
}
/** Defaults weekly letter view to next week on Saturday (6) and Sunday (0). */
export function resolveDefaultPlanWeek(dayOfWeek) {
    return dayOfWeek === 0 || dayOfWeek === 6 ? "naeste_uge" : "denne_uge";
}
