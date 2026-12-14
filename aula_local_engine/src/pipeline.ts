import {
  cleanDanishLessonSubject,
  consolidateTimetableLessons,
  diffDaysIso,
  type ExtractedAction,
  formatDanishActiveDayLabel,
  formatPickedUpShort,
  getMondayOfIsoWeekUtc,
  hashContent,
  isWeekendRollover,
  MENU_DOC_RE,
  normalizeOcrText,
  reconcileFamilyAulaPlan,
  resolveNextSchoolDayIso,
  shouldFlipToTomorrow,
  TIMETABLE_GEAR_RULES,
  type TimedTimetableLesson,
  type TimetableLesson,
  type UgeplanDocLike,
} from "skole-parser";
import { inferIsoWeekFromText } from "./html-clean.js";
import {
  buildPostSummaryText,
  enrichActions,
  extractWithOptionalOnnx,
  getParserVersion,
  type OnnxGateLike,
  resolveTextOrHtml,
  runParseTextPipeline,
} from "./pipeline-helpers.js";
import type {
  ChildViewState,
  PostSummary,
  ReconcileRequest,
  ReconcileResponse,
} from "./types.js";

export { getParserVersion, runParseTextPipeline };

const UGEBREV_SUBJECT_RE = /^(?:ugebrev|ugeplan|nyhedsbrev)/i;
const MAX_ONNX_RESCUE_AGE_DAYS = 21;
const MIN_ONNX_RESCUE_BODY_CHARS = 15;
const FORBIDDEN_OBJECT_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function isSafeObjectKey(v: unknown): v is string {
  return typeof v === "string" && v.length > 0 && !FORBIDDEN_OBJECT_KEYS.has(v);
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

function shouldAllowPostOrMessageOnnxRescue(params: {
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

export async function runReconcilePipeline(
  req: ReconcileRequest,
  onnxRunner: OnnxGateLike | null,
  defaultEnableOnnx: boolean,
): Promise<ReconcileResponse> {
  const t0 = Date.now();
  const useOnnx = req.useOnnxGate ?? defaultEnableOnnx;
  const extractedActions: ExtractedAction[] = [];
  const actionSourceMap: Record<string, string> = Object.create(null);
  const actionProducedBy: Record<string, string> = Object.create(null);
  const weekPlanDocs: UgeplanDocLike[] = [];
  const calendarLessons: TimetableLesson[] = [];
  const lessonsByDate: Record<string, Record<string, TimedTimetableLesson[]>> =
    Object.create(null);
  const childViews: ChildViewState[] = [];
  const presence: Array<{
    childName: string;
    statusCode?: number;
    statusLabel: string;
  }> = [];

  let onnxGateApplied = false;
  let onnxSuppressedCount = 0;
  let onnxRescuedCount = 0;

  const childGearRules = new Map<string, Set<string>>();

  for (const child of req.children ?? []) {
    if (!child || typeof child !== "object" || !isSafeObjectKey(child.name)) {
      continue;
    }
    const flip = shouldFlipToTomorrow({
      presenceState: child.presenceState ?? null,
      isEveningWindow: Boolean(req.isEveningWindow),
      ...(req.checkedOutStates
        ? { checkedOutStates: req.checkedOutStates }
        : {}),
      ...(req.noisyPresenceStates
        ? { noisyPresenceStates: req.noisyPresenceStates }
        : {}),
    });
    const childActiveDay = resolveNextSchoolDayIso(
      req.today,
      flip.showTomorrow,
    );
    childViews.push({
      name: child.name,
      showTomorrow: flip.showTomorrow,
      flipReason: flip.reason,
      activeDay: childActiveDay,
      activeDayLabel: formatDanishActiveDayLabel(req.today, childActiveDay),
      isWeekendRollover: isWeekendRollover(req.today, flip.showTomorrow),
      pickedUpShort: formatPickedUpShort(child.pickedUpBy),
    });

    if (child.presenceState) {
      presence.push({
        childName: child.name,
        ...(child.presenceCode !== undefined
          ? { statusCode: child.presenceCode }
          : {}),
        statusLabel: child.presenceState,
      });
    }

    if (Array.isArray(child.enabledGearRules)) {
      childGearRules.set(
        child.name.trim().toLowerCase(),
        new Set(child.enabledGearRules),
      );
    }

    const rawByDate = new Map<string, TimedTimetableLesson[]>();
    for (const lesson of child.timetableLessons ?? []) {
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
      dateBucket[child.name] = consolidated;
      for (const item of consolidated) {
        calendarLessons.push({
          child: child.name,
          date: dateIso,
          subject: cleanDanishLessonSubject(item.subject),
          ...(item.note ? { note: item.note } : {}),
        });
      }
    }

    for (const wp of child.weekPlans ?? []) {
      const plainText = resolveTextOrHtml(wp.text, wp.html);
      if (!plainText.trim()) continue;
      const isoWeek =
        wp.isoWeek || inferIsoWeekFromText(plainText, req.today, wp.weekKey);
      const docId =
        wp.id || hashContent(`${child.name}|${wp.weekKey}|${isoWeek}`);
      const weekStartIso = getMondayOfIsoWeekUtc(isoWeek) ?? req.today;

      weekPlanDocs.push({
        id: docId,
        childName: child.name,
        weekKey: wp.weekKey,
        isoWeek,
        provider: wp.provider ?? "Aula",
        plainText,
        sections: [],
      });

      const res = await extractWithOptionalOnnx(
        plainText,
        {
          today: req.today,
          child: child.name,
          source: "prose",
          weekStartIso,
        },
        onnxRunner,
        useOnnx,
      );
      if (res.onnxApplied) onnxGateApplied = true;
      onnxSuppressedCount += res.suppressedCount;
      onnxRescuedCount += res.rescuedCount;

      for (const a of res.actions) {
        extractedActions.push(a);
        actionSourceMap[a.id] = `uge:${docId}`;
        actionProducedBy[a.id] = res.onnxApplied
          ? "heuristic+onnx"
          : "heuristic";
      }
    }
  }

  const allPosts = [...(req.posts ?? []), ...(req.messages ?? [])];
  const postSummaries: PostSummary[] = [];
  const reconcilePosts: Array<{
    postId: string;
    childName?: string;
    publishedAt?: string;
    title: string;
    bodyText: string;
  }> = [];
  const reconcileThreads: Array<{
    threadId: string;
    childName?: string;
    publishedAt?: string;
    subject: string;
    bodyText: string;
  }> = [];

  for (const item of allPosts) {
    const bodyText = resolveTextOrHtml(item.text, item.html);
    const attBlocks = (item.attachmentTexts ?? [])
      .map((att) =>
        att.isOcr ? normalizeOcrText(att.text) : att.text.trim(),
      )
      .filter(Boolean);
    const combined = [item.title, bodyText, ...attBlocks]
      .filter(Boolean)
      .join("\n\n");
    const pubDate = item.publishedAt?.slice(0, 10);
    const sourceKey =
      item.kind === "message" ? `th:${item.id}` : `post:${item.id}`;

    if (item.kind === "message") {
      reconcileThreads.push({
        threadId: item.id,
        ...(item.child ? { childName: item.child } : {}),
        ...(item.publishedAt ? { publishedAt: item.publishedAt } : {}),
        subject: item.title,
        bodyText: [bodyText, ...attBlocks].filter(Boolean).join("\n\n"),
      });
    } else {
      reconcilePosts.push({
        postId: item.id,
        ...(item.child ? { childName: item.child } : {}),
        ...(item.publishedAt ? { publishedAt: item.publishedAt } : {}),
        title: item.title,
        bodyText: [bodyText, ...attBlocks].filter(Boolean).join("\n\n"),
      });
    }

    const isMessage = item.kind === "message";
    const itemBodyWithAtts = [bodyText, ...attBlocks].filter(Boolean).join("\n\n");
    const itemSubjectHint =
      isMessage && UGEBREV_SUBJECT_RE.test(item.title)
        ? undefined
        : item.title;
    const allowOnnxRescue = shouldAllowPostOrMessageOnnxRescue({
      title: item.title,
      bodyText: itemBodyWithAtts,
      ...(pubDate ? { pubDate } : {}),
      today: req.today,
    });

    const res = await extractWithOptionalOnnx(
      combined,
      {
        today: req.today,
        ...(item.child ? { child: item.child } : {}),
        source: isMessage ? "prose" : "post",
        ...(itemSubjectHint ? { subjectHint: itemSubjectHint } : {}),
        ...(pubDate ? { publishedDateIso: pubDate } : {}),
      },
      onnxRunner,
      useOnnx,
      allowOnnxRescue,
    );
    if (res.onnxApplied) onnxGateApplied = true;
    onnxSuppressedCount += res.suppressedCount;
    onnxRescuedCount += res.rescuedCount;

    for (const a of res.actions) {
      extractedActions.push(a);
      actionSourceMap[a.id] = sourceKey;
      actionProducedBy[a.id] = res.onnxApplied ? "heuristic+onnx" : "heuristic";
    }

    postSummaries.push({
      id: item.id,
      kind: item.kind,
      ...(item.child ? { child: item.child } : {}),
      title: item.title,
      ...(item.publishedAt ? { publishedAt: item.publishedAt } : {}),
      relevant: res.actions.length > 0,
      actionCount: res.actions.length,
      summary: buildPostSummaryText(item, res.actions),
      actionIds: res.actions.map((a) => a.id),
    });
  }

  for (const note of req.notes ?? []) {
    const cleanText = note.isOcr ? normalizeOcrText(note.text) : note.text;
    const res = await extractWithOptionalOnnx(
      cleanText,
      {
        today: req.today,
        ...(note.child ? { child: note.child } : {}),
        source: note.isOcr ? "photo" : "prose",
        ...(note.title ? { subjectHint: note.title } : {}),
        ...(note.publishedAt
          ? { publishedDateIso: note.publishedAt.slice(0, 10) }
          : {}),
        ...(note.isOcr ? { normalizeOcr: true } : {}),
      },
      onnxRunner,
      useOnnx,
    );
    if (res.onnxApplied) onnxGateApplied = true;
    onnxSuppressedCount += res.suppressedCount;
    onnxRescuedCount += res.rescuedCount;
    for (const a of res.actions) {
      extractedActions.push(a);
      actionSourceMap[a.id] = `manual:${note.id}`;
      actionProducedBy[a.id] = note.isOcr ? "ocr+heuristic" : "manual";
    }
  }

  const reconciled = reconcileFamilyAulaPlan({
    todayIso: req.today,
    calendarLessons,
    weekPlanDocs,
    extractedActions,
    threads: reconcileThreads,
    posts: reconcilePosts,
    presence,
    actionSourceMap,
    actionProducedBy,
  });

  const fallbackIds = new Set(reconciled.fallbacks.map((f) => f.id));
  const filteredActions =
    childGearRules.size === 0
      ? reconciled.actions
      : reconciled.actions.filter((a) => {
          if (!fallbackIds.has(a.id) || !a.child) return true;
          const allowedRules = childGearRules.get(a.child.trim().toLowerCase());
          if (!allowedRules) return true;
          const ruleId = GEAR_RULE_TITLE_TO_ID.get(a.title);
          return !ruleId || allowedRules.has(ruleId);
        });

  const enriched = enrichActions(
    filteredActions,
    reconciled.actionSourceMap,
    reconciled.actionProducedBy,
  );
  const contentHash = hashContent(
    JSON.stringify({
      today: req.today,
      ids: enriched.map((a) => `${a.id}:${a.date ?? ""}:${a.deadline ?? ""}`),
    }),
  );

  const anyShowTomorrow =
    childViews.length > 0
      ? childViews.some((c) => c.showTomorrow)
      : Boolean(req.isEveningWindow);
  const activeDay = resolveNextSchoolDayIso(req.today, anyShowTomorrow);
  const activeDayLabel = formatDanishActiveDayLabel(req.today, activeDay);
  const weekendRollover = isWeekendRollover(req.today, anyShowTomorrow);

  return {
    ok: true,
    parserVersion: getParserVersion(),
    today: req.today,
    activeDay,
    activeDayLabel,
    isWeekendRollover: weekendRollover,
    contentHash,
    elapsedMs: Date.now() - t0,
    onnxGateApplied,
    onnxSuppressedCount,
    onnxRescuedCount,
    children: childViews,
    lessonsByDate,
    actions: enriched,
    husk: enriched.filter((a) => a.stream === "kid_packing"),
    parentTasks: enriched.filter((a) => a.stream === "parent_task"),
    postSummaries,
  };
}
