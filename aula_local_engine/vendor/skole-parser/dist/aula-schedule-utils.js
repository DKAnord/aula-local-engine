/**
 * Pure Danish Aula schedule, rollover, and presence-label helpers.
 * Zero Node built-ins and zero network calls.
 */
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const PAREN_ROLE_RE = /\(([^()]+)\)/g;
const VIKAR_PREFIX_RE = /^vikar\s*:\s*/i;
const EMPTY_VALUE_SET = new Set([
    "",
    "n/a",
    "none",
    "null",
    "unknown",
    "unavailable",
]);
const OVERLAY_SUBJECTS = new Set(["pæd", "støt", "støtte", "tima"]);
/** Monday=0 .. Sunday=6 Danish weekday display names. */
export const DANISH_WEEKDAYS = [
    "Mandag",
    "Tirsdag",
    "Onsdag",
    "Torsdag",
    "Fredag",
    "Lørdag",
    "Søndag",
];
/** Canonical Danish school timetable abbreviations -> clean parent-facing names. */
export const DANISH_SUBJECT_ABBREV_MAP = {
    dan: "Dansk",
    mat: "Matematik",
    idr: "Idræt",
    eng: "Engelsk",
    bil: "Billedkunst",
    mus: "Musik",
    "n/t": "Natur/Tek",
    nt: "Natur/Tek",
    kri: "Kristendom",
    hds: "Håndværk",
    "h&d": "Håndværk",
    svø: "Svømning",
    bib: "Bibliotek",
    usu: "Understøttende",
    bhk: "Børnehaveklasse",
    "mini sfo": "SFO",
    tys: "Tysk",
    fra: "Fransk",
    his: "Historie",
    sam: "Samfundsfag",
    bio: "Biologi",
    geo: "Geografi",
    fys: "Fysik/Kemi",
    "f/k": "Fysik/Kemi",
    mad: "Madkundskab",
};
function parseIsoDateUtc(iso) {
    const m = ISO_DATE_RE.exec(iso.trim());
    if (!m)
        return null;
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const d = new Date(Date.UTC(year, month - 1, day));
    if (d.getUTCFullYear() !== year ||
        d.getUTCMonth() !== month - 1 ||
        d.getUTCDate() !== day) {
        return null;
    }
    return d;
}
function formatUtcIsoDate(d) {
    const y = String(d.getUTCFullYear()).padStart(4, "0");
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}
function addUtcDays(d, days) {
    return new Date(d.getTime() + days * 86_400_000);
}
/** ISO weekday index: Monday=0 .. Friday=4, Saturday=5, Sunday=6. */
function isoWeekdayIndex(d) {
    return (d.getUTCDay() + 6) % 7;
}
/**
 * Resolves the active school day ISO date, rolling Saturday/Sunday forward to Monday.
 * Examples:
 * - Friday + showTomorrow=true -> Monday
 * - Saturday + showTomorrow=false -> Monday
 * - Tuesday + showTomorrow=true -> Wednesday
 */
export function resolveNextSchoolDayIso(todayIso, showTomorrow) {
    const base = parseIsoDateUtc(todayIso);
    if (!base)
        return todayIso;
    let target = showTomorrow ? addUtcDays(base, 1) : base;
    const wd = isoWeekdayIndex(target);
    if (wd >= 5) {
        target = addUtcDays(target, 7 - wd);
    }
    return formatUtcIsoDate(target);
}
/** Returns true when today or the flipped target date falls on a weekend (Sat/Sun). */
export function isWeekendRollover(todayIso, showTomorrow) {
    const base = parseIsoDateUtc(todayIso);
    if (!base)
        return false;
    const target = showTomorrow ? addUtcDays(base, 1) : base;
    return isoWeekdayIndex(base) >= 5 || isoWeekdayIndex(target) >= 5;
}
/** Formats a Danish active-day label: "I dag", "I morgen", or e.g. "Mandag 14/12". */
export function formatDanishActiveDayLabel(todayIso, activeDayIso) {
    if (activeDayIso === todayIso)
        return "I dag";
    const base = parseIsoDateUtc(todayIso);
    const target = parseIsoDateUtc(activeDayIso);
    if (!base || !target)
        return activeDayIso;
    if (isoWeekdayIndex(base) < 5 &&
        formatUtcIsoDate(addUtcDays(base, 1)) === activeDayIso) {
        return "I morgen";
    }
    const weekday = DANISH_WEEKDAYS[isoWeekdayIndex(target)] ?? "";
    return `${weekday} ${target.getUTCDate()}/${target.getUTCMonth() + 1}`;
}
/**
 * Strips Aula teacher/substitute suffixes after "," and expands common Danish
 * timetable abbreviations (e.g. "DAN, Anders Hansen" -> "Dansk").
 */
export function cleanDanishLessonSubject(rawSummary) {
    const trimmed = rawSummary.trim();
    if (!trimmed)
        return "";
    const commaIdx = trimmed.indexOf(",");
    const head = commaIdx >= 0 ? trimmed.slice(0, commaIdx).trim() : trimmed;
    const base = (head || trimmed).replace(VIKAR_PREFIX_RE, "").trim();
    const norm = base.replace(/\s+/g, " ").trim();
    const key = norm.replace(/\.+$/, "").toLowerCase();
    return DANISH_SUBJECT_ABBREV_MAP[key] ?? norm;
}
/** Returns true for co-teacher / support overlay subjects (PÆD, Støt, Støtte, TIMA). */
export function isCoTeacherOverlaySubject(subject) {
    const key = subject.trim().replace(/\.+$/, "").toLowerCase();
    return OVERLAY_SUBJECTS.has(key);
}
/**
 * Cleans subjects, suppresses co-teacher overlays at occupied start slots,
 * deduplicates identical slots, and merges adjacent double lessons.
 */
export function consolidateTimetableLessons(rawItems) {
    const cleaned = rawItems
        .map((item) => ({
        ...item,
        subject: cleanDanishLessonSubject(item.subject),
        start: item.start ?? null,
        end: item.end ?? null,
        note: item.note ?? null,
    }))
        .filter((item) => item.subject.length > 0);
    const mainStarts = new Set();
    for (const item of cleaned) {
        if (!isCoTeacherOverlaySubject(item.subject)) {
            mainStarts.add(item.start);
        }
    }
    const deduped = new Map();
    for (const item of cleaned) {
        if (isCoTeacherOverlaySubject(item.subject) && mainStarts.has(item.start)) {
            continue;
        }
        const key = `${item.start ?? ""}|${item.subject.toLowerCase()}`;
        const existing = deduped.get(key);
        if (!existing) {
            deduped.set(key, { ...item });
            continue;
        }
        if (item.end && (!existing.end || item.end > existing.end)) {
            existing.end = item.end;
        }
        if (!existing.note && item.note) {
            existing.note = item.note;
        }
    }
    const sorted = Array.from(deduped.values()).sort((a, b) => {
        const startCmp = (a.start || "99:99").localeCompare(b.start || "99:99");
        if (startCmp !== 0)
            return startCmp;
        return a.subject.toLowerCase().localeCompare(b.subject.toLowerCase());
    });
    const merged = [];
    const lastBySubj = new Map();
    for (const item of sorted) {
        const subjKey = item.subject.toLowerCase();
        const prev = lastBySubj.get(subjKey);
        // Distinct notes may mark only one of the two periods as cancelled.
        if (prev?.end &&
            item.start &&
            prev.end === item.start &&
            (prev.note ?? "").trim() === (item.note ?? "").trim()) {
            if (item.end && item.end > prev.end) {
                prev.end = item.end;
            }
            if (!prev.note && item.note) {
                prev.note = item.note;
            }
            continue;
        }
        const entry = { ...item };
        merged.push(entry);
        lastBySubj.set(subjKey, entry);
    }
    return merged;
}
/**
 * Shortens Aula exitWith labels for compact parent UIs:
 * - "Anders Jensen (Far)" -> "Far"
 * - "Sofie Hansen" -> "Sofie"
 */
export function formatPickedUpShort(raw) {
    if (raw === null || raw === undefined)
        return null;
    const text = String(raw).trim();
    if (EMPTY_VALUE_SET.has(text.toLowerCase()))
        return null;
    const roles = [];
    for (const match of text.matchAll(PAREN_ROLE_RE)) {
        const role = (match[1] ?? "").trim();
        if (role)
            roles.push(role);
    }
    for (let i = roles.length - 1; i >= 0; i--) {
        const role = roles[i];
        if (role && role.length <= 14)
            return role;
    }
    const firstRaw = text.split(/\s+/)[0] ?? "";
    const first = firstRaw.replace(/^[ ,;:\-()]+|[ ,;:\-()]+$/g, "");
    if (!first)
        return null;
    return first.length > 16 ? `${first.slice(0, 15).trimEnd()}…` : first;
}
