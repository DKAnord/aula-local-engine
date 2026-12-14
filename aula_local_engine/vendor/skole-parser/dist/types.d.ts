export type ItemType = "husk" | "tur" | "foedselsdag" | "betaling" | "svarfrist" | "aendring";
export type ActionSource = "prose" | "calendar" | "photo" | "post" | "timetable";
export type AudienceStream = "kid_packing" | "parent_task";
export type ActionCompletionKind = "pakket" | "udfoert" | "set";
export interface TimetableLesson {
    child?: string;
    date: string;
    subject: string;
    note?: string;
}
export interface RawLlmItem {
    date_text?: string | null;
    date?: string | null;
    deadline?: string | null;
    type?: string | null;
    title?: string | null;
    time_place?: string | null;
    rsvp_or_pay?: string | null;
    payment_or_rsvp?: string | null;
    quote?: string | null;
    prep_note?: string | null;
    prep_lead_days?: number | string | null;
}
export interface ExtractedAction {
    id: string;
    child?: string;
    source: ActionSource;
    date: string | null;
    deadline: string | null;
    type: ItemType;
    title: string;
    timePlace: string | null;
    rsvpPhone: string | null;
    mobilePayBox: string | null;
    amountDkk: number | null;
    url: string | null;
    quote: string;
    prepLeadDays: number;
    smsRsvpHref: string | null;
}
export interface TextChunk {
    kind: "prose" | "post";
    label: string;
    child?: string;
    publishedDate?: string;
    contentHash: string;
    text: string;
}
export interface CalendarEntry {
    date: string;
    rawDate: string;
    text: string;
    child?: string;
}
export interface PreprocessResult {
    chunks: TextChunk[];
    calendarEntries: CalendarEntry[];
}
export interface NormalizeOptions {
    today: string;
    child?: string;
    source?: ActionSource;
    sourceText?: string;
    includePast?: boolean;
    weekStartIso?: string;
    subjectHint?: string;
    publishedDateIso?: string;
}
export interface HeuristicOptions {
    today: string;
    child?: string;
    source?: ActionSource;
    includePast?: boolean;
    weekStartIso?: string;
    subjectHint?: string;
    publishedDateIso?: string;
    normalizeOcr?: boolean;
}
