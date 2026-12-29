import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyOnnxGateToActions,
  classifyAudienceStream,
  type ExtractedAction,
  extractHeuristicActions,
  extractOnnxRescueCandidates,
  type HeuristicOptions,
  isHardAnchoredOnnxAction,
  normalizeOcrText,
  type OnnxGateScore,
  resolveActionCompletionKind,
} from "skole-parser";
import { htmlToStructuredText } from "./html-clean.js";
import type {
  EnrichedAction,
  ParseTextRequest,
  PostOrMessageInput,
} from "./types.js";

export interface OnnxGateLike {
  ensureReady(): Promise<boolean>;
  classifyBatch(texts: string[]): Promise<Array<OnnxGateScore | null>>;
  getThresholds(): { noiseThreshold: number; rescueThreshold: number };
}

let cachedParserVersion: string | null = null;

export function getParserVersion(): string {
  if (cachedParserVersion) return cachedParserVersion;
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const pkgPath = join(here, "..", "vendor", "skole-parser", "package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
      version?: string;
    };
    cachedParserVersion = pkg.version ?? "unknown";
  } catch {
    cachedParserVersion = "unknown";
  }
  return cachedParserVersion;
}

const PARENT_SIGNUP_VERB_RE =
  /(?:^|[^a-zæøå])(skrive\s+(?:jer|sig)\s+p[åa]|tilmeld(?:e\s+(?:jer|sig)|ing)|udfyld[a-zæøå]*\s+(?:tilmelding|seddel|skema)|bestil(?:le)?\s+(?:mad|morgenmad|frokost)|indbetal[a-zæøå]*|t[øo]m[a-zæøå]*\s+postmappe|svar\s+p[åa]\s+(?:besked|invitation)|underskriv[a-zæøå]*|s[æa]t\s+kryds\s+i\s+kalender)(?=$|[^a-zæøå])/i;

const KID_PACK_NOUN_RE =
  /(?:^|[^a-zæøå])(madpakke|idr[æa]tst[øo]j|badet[øo]j|skiftet[øo]j|regnt[øo]j|flyverdragt|drikkedunk|biblioteksb[øo]ger|chromebook|h[øo]retelefoner|penalhus|cykelhjelm)(?=$|[^a-zæøå])/i;

const RETROSPECTIVE_PRAISE_RE =
  /(?:^|[^a-zæøå])(hvor\s+var\b.{0,50}(?:fint|godt|hyggeligt|dejligt|sk[øo]nt|sejt|flotte?|smukt)|det\s+var\s+(?:s[åa]\s+)?(?:fint|godt|hyggeligt|dejligt|sk[øo]nt|sejt|smukt)|tak\s+for\s+(?:en\s+)?(?:dejlig|god|hyggelig|fin|sk[øo]n|smuk))(?=$|[^a-zæøå])/i;

const FUTURE_ACTION_CUE_RE =
  /(?:^|[^a-zæøå])(husk|medbring|skal\s+(?:have|medbringe|aflevere|betale|tilmelde|m[øo]de|p[åa]\s+tur)|senest|frist|s\.?u\.?|tilmeld|indbetal|kl\.?\s*\d{1,2})(?=$|[^a-zæøå])/i;

export function isRetrospectivePraiseOnly(action: ExtractedAction): boolean {
  if (action.deadline || action.amountDkk || action.mobilePayBox || action.rsvpPhone) {
    return false;
  }
  const text = `${action.title} ${action.quote}`.trim();
  if (!RETROSPECTIVE_PRAISE_RE.test(text)) return false;
  return !FUTURE_ACTION_CUE_RE.test(text);
}

export function refineAudienceStream(
  action: ExtractedAction,
): "kid_packing" | "parent_task" {
  const base = classifyAudienceStream(action);
  if (base === "parent_task") return "parent_task";
  const text = `${action.title} ${action.quote}`.trim();
  if (PARENT_SIGNUP_VERB_RE.test(text) && !KID_PACK_NOUN_RE.test(text)) {
    return "parent_task";
  }
  return base;
}

export function enrichActions(
  actions: ExtractedAction[],
  actionSourceMap: Record<string, string>,
  actionProducedBy: Record<string, string>,
): EnrichedAction[] {
  return actions.map((a) => {
    const stream = refineAudienceStream(a);
    const completionKind =
      stream === "parent_task" ? "udfoert" : resolveActionCompletionKind(a);
    return {
      ...a,
      stream,
      completionKind,
      sourceKey: actionSourceMap[a.id] ?? a.source,
      producedBy: actionProducedBy[a.id] ?? "heuristic",
    };
  });
}

export async function extractWithOptionalOnnx(
  rawText: string,
  options: HeuristicOptions,
  onnxRunner: OnnxGateLike | null,
  enableOnnxForCall: boolean,
  allowOnnxRescue = true,
): Promise<{
  actions: ExtractedAction[];
  onnxApplied: boolean;
  suppressedCount: number;
  rescuedCount: number;
}> {
  const heuristicActions = extractHeuristicActions(rawText, options).filter(
    (a) => !isRetrospectivePraiseOnly(a),
  );
  const source = options.source ?? "prose";
  if (
    !enableOnnxForCall ||
    !onnxRunner ||
    source === "photo" ||
    source === "calendar" ||
    source === "timetable"
  ) {
    return {
      actions: heuristicActions,
      onnxApplied: false,
      suppressedCount: 0,
      rescuedCount: 0,
    };
  }

  const unanchoredIndices: number[] = [];
  const heuristicInputs: string[] = [];
  for (let i = 0; i < heuristicActions.length; i += 1) {
    const a = heuristicActions[i];
    if (!a || (a.source !== "prose" && a.source !== "post")) continue;
    if (isHardAnchoredOnnxAction(a)) continue;
    unanchoredIndices.push(i);
    heuristicInputs.push((a.quote || a.title).trim());
  }

  const rescueCandidates = allowOnnxRescue
    ? extractOnnxRescueCandidates(rawText, options, heuristicActions)
    : [];
  const rescueInputs = rescueCandidates.map((c) => c.segment);
  if (heuristicInputs.length === 0 && rescueInputs.length === 0) {
    return {
      actions: heuristicActions,
      onnxApplied: false,
      suppressedCount: 0,
      rescuedCount: 0,
    };
  }

  const ready = await onnxRunner.ensureReady();
  if (!ready) {
    return {
      actions: heuristicActions,
      onnxApplied: false,
      suppressedCount: 0,
      rescuedCount: 0,
    };
  }

  const allScores = await onnxRunner.classifyBatch([
    ...heuristicInputs,
    ...rescueInputs,
  ]);

  // Failed inference batches return one null per input. In that case the
  // result and provenance must match the heuristic-only path.
  if (!allScores.some((score) => score != null)) {
    return {
      actions: heuristicActions,
      onnxApplied: false,
      suppressedCount: 0,
      rescuedCount: 0,
    };
  }

  const heuristicGateScores: Array<OnnxGateScore | null> = new Array(
    heuristicActions.length,
  ).fill(null);
  for (let bi = 0; bi < unanchoredIndices.length; bi += 1) {
    const actIdx = unanchoredIndices[bi];
    if (actIdx !== undefined) {
      heuristicGateScores[actIdx] = allScores[bi] ?? null;
    }
  }
  const rescueGateScores = allScores.slice(heuristicInputs.length);
  const gated = applyOnnxGateToActions({
    heuristicActions,
    heuristicGateScores,
    rescueCandidates,
    rescueGateScores,
    options,
    thresholds: onnxRunner.getThresholds(),
  });

  return {
    actions: gated.actions.filter((a) => !isRetrospectivePraiseOnly(a)),
    onnxApplied: true,
    suppressedCount: gated.suppressedCount,
    rescuedCount: gated.rescuedCount,
  };
}

export function resolveTextOrHtml(text?: string, html?: string): string {
  return text?.trim() ? text : htmlToStructuredText(html ?? "");
}

export async function runParseTextPipeline(
  req: ParseTextRequest,
  onnxRunner: OnnxGateLike | null,
  defaultEnableOnnx: boolean,
): Promise<{
  ok: true;
  parserVersion: string;
  elapsedMs: number;
  onnxGateApplied: boolean;
  actions: EnrichedAction[];
  husk: EnrichedAction[];
  parentTasks: EnrichedAction[];
}> {
  const t0 = Date.now();
  const baseText = resolveTextOrHtml(req.text, req.html);
  const cleanText = req.normalizeOcr ? normalizeOcrText(baseText) : baseText;
  const useOnnx = req.useOnnxGate ?? defaultEnableOnnx;
  const opts: HeuristicOptions = {
    today: req.today,
    ...(req.child ? { child: req.child } : {}),
    source: req.source ?? "prose",
    ...(req.publishedDateIso ? { publishedDateIso: req.publishedDateIso } : {}),
    ...(req.subjectHint ? { subjectHint: req.subjectHint } : {}),
    ...(req.normalizeOcr ? { normalizeOcr: true } : {}),
  };

  const res = await extractWithOptionalOnnx(
    cleanText,
    opts,
    onnxRunner,
    useOnnx,
  );
  const srcMap: Record<string, string> = Object.create(null) as Record<string, string>;
  const prodMap: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const a of res.actions) {
    srcMap[a.id] = opts.source ?? "prose";
    prodMap[a.id] = res.onnxApplied ? "heuristic+onnx" : "heuristic";
  }
  const enriched = enrichActions(res.actions, srcMap, prodMap);
  return {
    ok: true,
    parserVersion: getParserVersion(),
    elapsedMs: Date.now() - t0,
    onnxGateApplied: res.onnxApplied,
    actions: enriched,
    husk: enriched.filter((a) => a.stream === "kid_packing"),
    parentTasks: enriched.filter((a) => a.stream === "parent_task"),
  };
}

export function buildPostSummaryText(
  item: PostOrMessageInput,
  actions: ExtractedAction[],
): string {
  if (actions.length === 0) return "Ingen handling krævet (ren info)";
  const snippets = actions.slice(0, 2).map((a) => {
    const datePart = a.date
      ? `${a.date.slice(8, 10)}/${a.date.slice(5, 7)} `
      : a.deadline
        ? `frist ${a.deadline.slice(8, 10)}/${a.deadline.slice(5, 7)} `
        : "";
    return `${datePart}${a.title}`.trim();
  });
  const suffix = actions.length > 2 ? ` (+${actions.length - 2})` : "";
  const joined = `${snippets.join(" · ")}${suffix}`;
  return joined.length > 180
    ? `${joined.slice(0, 177)}…`
    : joined || item.title;
}
