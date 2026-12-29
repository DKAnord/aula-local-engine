import { addDaysIso } from "./danish-date.js";
function compactIso(iso) {
    return iso.replace(/-/g, "");
}
function formatDtstamp(iso) {
    let base = iso ?? new Date().toISOString();
    if (/T.*[+-]\d{2}:?\d{2}$/.test(base)) {
        const ms = Date.parse(base);
        if (Number.isFinite(ms))
            base = new Date(ms).toISOString();
    }
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2}))?/.exec(base);
    if (!m?.[1] || !m[2] || !m[3])
        return "20261126T000000Z";
    const hh = m[4] ?? "00";
    const mm = m[5] ?? "00";
    const ss = m[6] ?? "00";
    return `${m[1]}${m[2]}${m[3]}T${hh}${mm}${ss}Z`;
}
function escapeIcsText(value) {
    return value
        .replace(/\\/g, "\\\\")
        .replace(/\r?\n/g, "\\n")
        .replace(/,/g, "\\,")
        .replace(/;/g, "\\;");
}
function buildDescription(action) {
    const parts = [];
    if (action.child)
        parts.push(`Barn: ${action.child}`);
    parts.push(action.quote);
    if (action.amountDkk !== null)
        parts.push(`Beløb: ${action.amountDkk} kr.`);
    if (action.mobilePayBox)
        parts.push(`MobilePay: ${action.mobilePayBox}`);
    if (action.rsvpPhone)
        parts.push(`SU tlf: ${action.rsvpPhone}`);
    if (action.url)
        parts.push(`Link: ${action.url}`);
    return parts.join("\n");
}
function buildVevent(params) {
    const endDate = addDaysIso(params.startDate, 1);
    const lines = [
        "BEGIN:VEVENT",
        `UID:${params.uid}`,
        `DTSTAMP:${params.dtstamp}`,
        `DTSTART;VALUE=DATE:${compactIso(params.startDate)}`,
        `DTEND;VALUE=DATE:${compactIso(endDate)}`,
        `SUMMARY:${escapeIcsText(params.summary)}`,
        `DESCRIPTION:${escapeIcsText(params.description)}`,
    ];
    if (params.location) {
        lines.push(`LOCATION:${escapeIcsText(params.location)}`);
    }
    lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escapeIcsText(params.summary)}`, `TRIGGER:-P${Math.max(0, params.triggerDays)}D`, "END:VALARM", "END:VEVENT");
    return lines;
}
export function generateIcs(actions, options) {
    const calName = options?.calendarName ?? "Skole & Aula";
    const dtstamp = formatDtstamp(options?.dtstampIso);
    const lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Taskero//skole-parser//DA",
        "CALSCALE:GREGORIAN",
        `X-WR-CALNAME:${escapeIcsText(calName)}`,
    ];
    for (const action of actions) {
        const childPrefix = action.child ? `${action.child}: ` : "";
        const description = buildDescription(action);
        if (action.date) {
            lines.push(...buildVevent({
                uid: `${action.id}@skole-seddel.local`,
                dtstamp,
                startDate: action.date,
                summary: `${childPrefix}${action.title}`,
                description,
                location: action.timePlace,
                triggerDays: action.prepLeadDays,
            }));
            if (action.deadline && action.deadline !== action.date) {
                lines.push(...buildVevent({
                    uid: `${action.id}-deadline@skole-seddel.local`,
                    dtstamp,
                    startDate: action.deadline,
                    summary: `Frist: ${childPrefix}${action.title}`,
                    description,
                    location: null,
                    triggerDays: 1,
                }));
            }
        }
        else if (action.deadline) {
            lines.push(...buildVevent({
                uid: `${action.id}-deadline@skole-seddel.local`,
                dtstamp,
                startDate: action.deadline,
                summary: `Frist: ${childPrefix}${action.title}`,
                description,
                location: action.timePlace,
                triggerDays: action.prepLeadDays,
            }));
        }
    }
    lines.push("END:VCALENDAR");
    return `${lines.join("\r\n")}\r\n`;
}
