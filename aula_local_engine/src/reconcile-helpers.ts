import {
  cleanDanishLessonSubject,
  consolidateTimetableLessons,
  diffDaysIso,
  type ExtractedAction,
  MENU_DOC_RE,
  TIMETABLE_GEAR_RULES,
  type TimedTimetableLesson,
  type TimetableLesson,
} from "skole-parser";
import type { ChildTimetableLessonInput } from "./types.js";

export const UGEBREV_SUBJECT_RE = /^(?:ugebrev|ugeplan|nyhedsbrev)/i;

const MAX_ONNX_RESCUE_AGE_DAYS = 21;
const MIN_ONNX_RESCUE_BODY_CHARS = 15;
const FORBIDDEN_OBJECT_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

export function isSafeObjectKey(v: unknown): v is string {
  return (
    typeof v === "string" && v.length > 0 && !FORBIDDEN_OBJECT_KEYS.has(v)
  );
}

export function isValidIsoDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const year = Number.parseInt(v.slice(0, 4), 10);
  const month = Number.parseInt(v.slice(5, 7), 10);
  const day = Number.parseInt(v.slice(8, 10), 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

const GEAR_RULE_TITLE_TO_ID = new Map<string, string>();
for (const rule of TIMETABLE_GEAR_RULES) {
  GEAR_RULE_TITLE_TO_ID.set(rule.title, rule.id);
  GEAR_RULE_TITLE_TO_ID.set(
    rule.title.replace("(fra skema)", "(fra ugeplan)"),
    rule.id,
  );
}

function isOlderThanDays(
  pubIso: string | undefined,
  todayIso: string,
  maxDays: number,
): boolean {
  if (!pubIso || !/^\d{4}-\d{2}-\d{2}$/.test(pubIso)) return false;
  try {
    return diffDaysIso(todayIso, pubIso) > maxDays;
  } catch {
    return false;
  }
}

export function shouldAllowPostOrMessageOnnxRescue(params: {
  title: string;
  bodyText: string;
  pubDate?: string;
  today: string;
}): boolean {
  if (params.bodyText.trim().length < MIN_ONNX_RESCUE_BODY_CHARS) return false;
  if (MENU_DOC_RE.test(`${params.title}\n${params.bodyText}`)) return false;
  if (isOlderThanDays(params.pubDate, params.today, MAX_ONNX_RESCUE_AGE_DAYS)) {
    return false;
  }
  return true;
}

export function filterChildGearFallbacks(
  actions: ExtractedAction[],
  fallbackIds: Set<string>,
  childGearRules: Map<string, Set<string>>,
): ExtractedAction[] {
  if (childGearRules.size === 0) return actions;
  return actions.filter((a) => {
    if (!fallbackIds.has(a.id) || !a.child) return true;
    const allowedRules = childGearRules.get(a.child.trim().toLowerCase());
    if (!allowedRules) return true;
    const ruleId = GEAR_RULE_TITLE_TO_ID.get(a.title);
    return !ruleId || allowedRules.has(ruleId);
  });
}

export function collectChildTimetableLessons(
  childName: string,
  lessons: ChildTimetableLessonInput[] | undefined,
  lessonsByDate: Record<string, Record<string, TimedTimetableLesson[]>>,
  calendarLessons: TimetableLesson[],
): void {
  const rawByDate = new Map<string, TimedTimetableLesson[]>();
  for (const lesson of lessons ?? []) {
    if (
      !lesson ||
      typeof lesson !== "object" ||
      !isSafeObjectKey(lesson.date) ||
      !isValidIsoDate(lesson.date) ||
      typeof lesson.subject !== "string"
    ) {
      continue;
    }
    const bucket = rawByDate.get(lesson.date) ?? [];
    bucket.push({
      subject: lesson.subject,
      start: lesson.start ?? null,
      end: lesson.end ?? null,
      note: lesson.note ?? null,
    });
    rawByDate.set(lesson.date, bucket);
  }
  for (const [dateIso, rawLessons] of rawByDate.entries()) {
    const consolidated = consolidateTimetableLessons(rawLessons);
    if (consolidated.length === 0) continue;
    let dateBucket = lessonsByDate[dateIso];
    if (!dateBucket) {
      dateBucket = Object.create(null) as Record<
        string,
        TimedTimetableLesson[]
      >;
      lessonsByDate[dateIso] = dateBucket;
    }
    dateBucket[childName] = consolidated;
    for (const item of consolidated) {
      calendarLessons.push({
        child: childName,
        date: dateIso,
        subject: cleanDanishLessonSubject(item.subject),
        ...(item.note ? { note: item.note } : {}),
      });
    }
  }
}
