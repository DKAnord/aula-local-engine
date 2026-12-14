import { readFileSync } from "node:fs";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { LocalDocumentExtractor } from "./document-ocr.js";
import { OnnxGateRunner } from "./onnx-gate.js";
import {
  getParserVersion,
  isSafeObjectKey,
  isValidIsoDate,
  runParseTextPipeline,
  runReconcilePipeline,
} from "./pipeline.js";
import type {
  EngineConfig,
  HealthResponse,
  ParseDocumentRequest,
  ParseTextRequest,
  ReconcileRequest,
} from "./types.js";

function loadEngineVersion(): string {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const pkg = JSON.parse(
      readFileSync(join(here, "..", "package.json"), "utf8"),
    ) as { version?: string };
    return typeof pkg.version === "string" && pkg.version.trim()
      ? pkg.version.trim()
      : "0.0.0";
  } catch {
    return "0.0.0";
  }
}

const ENGINE_VERSION = loadEngineVersion();
const MAX_BODY_BYTES = 16 * 1024 * 1024; // 16 MB for base64 PDFs/images
const VALID_TEXT_SOURCES = new Set(["prose", "post", "photo", "calendar"]);

function isOptionalString(v: unknown): v is string | undefined {
  return v === undefined || typeof v === "string";
}

function isOptionalBoolean(v: unknown): v is boolean | undefined {
  return v === undefined || typeof v === "boolean";
}

function validatePostItems(items: unknown, field: string): string | null {
  if (items === undefined) return null;
  if (!Array.isArray(items)) return `${field} must be an array`;
  for (const item of items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return `${field} items must be objects`;
    }
    const obj = item as Record<string, unknown>;
    if (
      typeof obj.id !== "string" ||
      typeof obj.title !== "string" ||
      !isOptionalString(obj.text) ||
      !isOptionalString(obj.html) ||
      !isOptionalString(obj.child) ||
      !isOptionalString(obj.publishedAt)
    ) {
      return `Invalid field types in ${field} item`;
    }
  }
  return null;
}

function validateReconcileBody(body: Record<string, unknown>): string | null {
  if (!isValidIsoDate(body.today) || !Array.isArray(body.children)) {
    return "Required fields: today (YYYY-MM-DD) and children[]";
  }
  for (const child of body.children) {
    if (!child || typeof child !== "object" || Array.isArray(child)) {
      return "Each entry in children[] must be an object";
    }
    const c = child as Record<string, unknown>;
    if (!isSafeObjectKey(c.name)) {
      return "Each child must have a valid string name";
    }
    if (c.weekPlans !== undefined) {
      if (!Array.isArray(c.weekPlans)) return "child.weekPlans must be an array";
      for (const wp of c.weekPlans) {
        if (!wp || typeof wp !== "object" || Array.isArray(wp)) {
          return "child.weekPlans entries must be objects";
        }
        const w = wp as Record<string, unknown>;
        if (
          !isOptionalString(w.text) ||
          !isOptionalString(w.html) ||
          !isOptionalString(w.isoWeek) ||
          !isOptionalString(w.provider)
        ) {
          return "Invalid field types in child.weekPlans";
        }
      }
    }
    if (c.timetableLessons !== undefined && !Array.isArray(c.timetableLessons)) {
      return "child.timetableLessons must be an array";
    }
  }
  const postsErr = validatePostItems(body.posts, "posts");
  if (postsErr) return postsErr;
  const msgsErr = validatePostItems(body.messages, "messages");
  if (msgsErr) return msgsErr;
  if (body.notes !== undefined) {
    if (!Array.isArray(body.notes)) return "notes must be an array";
    for (const note of body.notes) {
      if (!note || typeof note !== "object" || Array.isArray(note)) {
        return "notes entries must be objects";
      }
      const n = note as Record<string, unknown>;
      if (
        typeof n.id !== "string" ||
        typeof n.text !== "string" ||
        !isOptionalString(n.title) ||
        !isOptionalString(n.child) ||
        !isOptionalString(n.publishedAt)
      ) {
        return "Invalid field types in notes";
      }
    }
  }
  return null;
}

const LOG_RANK: Record<EngineConfig["logLevel"], number> = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
};

function loadConfigFromEnv(): EngineConfig {
  const here = dirname(fileURLToPath(import.meta.url));
  const rawLevel = (process.env.LOG_LEVEL ?? "info").toLowerCase();
  const logLevel: EngineConfig["logLevel"] =
    rawLevel === "error" ||
    rawLevel === "warn" ||
    rawLevel === "info" ||
    rawLevel === "debug"
      ? rawLevel
      : "info";

  return {
    port: Number.parseInt(process.env.PORT ?? "8787", 10) || 8787,
    host: process.env.HOST ?? "0.0.0.0",
    enableOcr: (process.env.ENABLE_OCR ?? "true").toLowerCase() !== "false",
    enableOnnxGate:
      (process.env.ENABLE_ONNX_GATE ?? "false").toLowerCase() === "true",
    ocrMaxConcurrency:
      Number.parseInt(process.env.OCR_MAX_CONCURRENCY ?? "1", 10) || 1,
    modelsDir: process.env.MODELS_DIR ?? join(here, "..", "models"),
    ...(process.env.MODEL_FILE_PATH
      ? { modelFilePath: process.env.MODEL_FILE_PATH }
      : {}),
    logLevel,
  };
}

function sendJson(
  res: ServerResponse,
  status: number,
  payload: unknown,
  extraHeaders?: Record<string, string>,
): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    ...(extraHeaders ?? {}),
  });
  res.end(body);
}

async function readJsonBody(
  req: IncomingMessage,
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw Object.assign(new Error("Payload too large"), { statusCode: 413 });
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw Object.assign(new Error("Invalid JSON body"), { statusCode: 400 });
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw Object.assign(new Error("JSON body must be an object"), {
      statusCode: 400,
    });
  }
  return parsed as Record<string, unknown>;
}

function decodeStrictBase64(raw: string): Buffer | null {
  const cleaned = raw.replace(/\s+/g, "");
  if (
    !cleaned ||
    cleaned.length % 4 !== 0 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      cleaned,
    )
  ) {
    return null;
  }
  const buf = Buffer.from(cleaned, "base64");
  return buf.length > 0 ? buf : null;
}

export function createEngineServer(config: EngineConfig): Server {
  const docExtractor = new LocalDocumentExtractor(
    config.enableOcr,
    config.ocrMaxConcurrency,
  );
  const onnxRunner = new OnnxGateRunner(
    config.modelsDir,
    config.enableOnnxGate,
    config.modelFilePath,
  );

  const log = (
    level: EngineConfig["logLevel"],
    msg: string,
    meta?: Record<string, unknown>,
  ) => {
    if (LOG_RANK[level] > LOG_RANK[config.logLevel]) return;
    const entry = {
      ts: new Date().toISOString(),
      level,
      msg,
      ...(meta ?? {}),
    };
    process.stdout.write(`${JSON.stringify(entry)}\n`);
  };

  return createServer(async (req, res) => {
    const method = req.method ?? "GET";
    const urlPath = (req.url ?? "/").split("?")[0] ?? "/";

    try {
      if (method === "GET" && urlPath === "/health") {
        const ocrProbe = await docExtractor.probeOcr();
        const payload: HealthResponse = {
          ok: true,
          engine: "aula-local-engine",
          version: ENGINE_VERSION,
          parserVersion: getParserVersion(),
          ocr: {
            enabled: config.enableOcr,
            available: ocrProbe.available,
            languages: ocrProbe.languages,
            maxConcurrency: config.ocrMaxConcurrency,
          },
          onnxGate: onnxRunner.getStatus(),
        };
        sendJson(res, 200, payload);
        return;
      }

      if (method === "POST" && urlPath === "/v1/reconcile") {
        const body = await readJsonBody(req);
        const reconcileErr = validateReconcileBody(body);
        if (reconcileErr) {
          sendJson(res, 400, { ok: false, error: reconcileErr });
          return;
        }
        const typedBody = body as unknown as ReconcileRequest;
        const result = await runReconcilePipeline(
          typedBody,
          onnxRunner,
          config.enableOnnxGate,
        );
        // Zero-PII structured telemetry log (counts & timings only)
        log("info", "reconcile_complete", {
          children: typedBody.children.length,
          actions: result.actions.length,
          husk: result.husk.length,
          parentTasks: result.parentTasks.length,
          onnxApplied: result.onnxGateApplied,
          elapsedMs: result.elapsedMs,
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === "POST" && urlPath === "/v1/parse/text") {
        const body = await readJsonBody(req);
        if (
          !isValidIsoDate(body.today) ||
          !isOptionalString(body.text) ||
          !isOptionalString(body.html) ||
          !isOptionalString(body.child) ||
          !isOptionalString(body.publishedDateIso) ||
          !isOptionalString(body.subjectHint) ||
          !isOptionalBoolean(body.normalizeOcr) ||
          !isOptionalBoolean(body.useOnnxGate) ||
          (body.source !== undefined &&
            (typeof body.source !== "string" ||
              !VALID_TEXT_SOURCES.has(body.source))) ||
          (!body.text && !body.html)
        ) {
          sendJson(res, 400, {
            ok: false,
            error: "Required fields: today (YYYY-MM-DD) and string text or html",
          });
          return;
        }
        const result = await runParseTextPipeline(
          body as unknown as ParseTextRequest,
          onnxRunner,
          config.enableOnnxGate,
        );
        log("info", "parse_text_complete", {
          actions: result.actions.length,
          onnxApplied: result.onnxGateApplied,
          elapsedMs: result.elapsedMs,
        });
        sendJson(res, 200, result);
        return;
      }

      if (method === "POST" && urlPath === "/v1/parse/document") {
        const body = await readJsonBody(req);
        if (
          !isValidIsoDate(body.today) ||
          typeof body.contentBase64 !== "string" ||
          !body.contentBase64 ||
          !isOptionalString(body.filename) ||
          !isOptionalString(body.mimeType) ||
          !isOptionalString(body.child) ||
          !isOptionalString(body.publishedDateIso) ||
          !isOptionalString(body.subjectHint) ||
          !isOptionalBoolean(body.useOnnxGate)
        ) {
          sendJson(res, 400, {
            ok: false,
            error:
              "Required fields: today (YYYY-MM-DD), contentBase64, and optional string metadata",
          });
          return;
        }
        const typedDoc = body as unknown as Partial<ParseDocumentRequest> & {
          today: string;
          contentBase64: string;
        };
        const t0 = Date.now();
        const buf = decodeStrictBase64(typedDoc.contentBase64);
        if (!buf) {
          sendJson(res, 400, {
            ok: false,
            error: "Invalid or empty contentBase64",
          });
          return;
        }
        const extracted = await docExtractor.extractText(
          buf,
          typedDoc.mimeType ?? "application/octet-stream",
          typedDoc.filename ?? "document",
        );
        const parsed = extracted.text
          ? await runParseTextPipeline(
              {
                text: extracted.text,
                today: typedDoc.today,
                ...(typedDoc.child ? { child: typedDoc.child } : {}),
                source: extracted.ocrUsed ? "photo" : "post",
                ...(typedDoc.publishedDateIso
                  ? { publishedDateIso: typedDoc.publishedDateIso }
                  : {}),
                ...(typedDoc.subjectHint
                  ? { subjectHint: typedDoc.subjectHint }
                  : {}),
                normalizeOcr: extracted.ocrUsed,
                ...(typedDoc.useOnnxGate !== undefined
                  ? { useOnnxGate: typedDoc.useOnnxGate }
                  : {}),
              },
              onnxRunner,
              config.enableOnnxGate,
            )
          : {
              ok: true as const,
              parserVersion: getParserVersion(),
              elapsedMs: 0,
              onnxGateApplied: false,
              actions: [],
              husk: [],
              parentTasks: [],
            };
        const elapsedMs = Date.now() - t0;
        log("info", "parse_document_complete", {
          method: extracted.method,
          ocrUsed: extracted.ocrUsed,
          pages: extracted.pagesProcessed,
          actions: parsed.actions.length,
          elapsedMs,
        });
        sendJson(res, 200, {
          ok: true,
          parserVersion: parsed.parserVersion,
          extraction: {
            method: extracted.method,
            ocrUsed: extracted.ocrUsed,
            pagesProcessed: extracted.pagesProcessed,
            textLength: extracted.text.length,
            ...(extracted.warning ? { warning: extracted.warning } : {}),
          },
          onnxGateApplied: parsed.onnxGateApplied,
          elapsedMs,
          actions: parsed.actions,
          husk: parsed.husk,
          parentTasks: parsed.parentTasks,
        });
        return;
      }

      sendJson(res, 404, { ok: false, error: "Not found" });
    } catch (err) {
      const status =
        typeof err === "object" &&
        err !== null &&
        "statusCode" in err &&
        typeof (err as { statusCode?: unknown }).statusCode === "number"
          ? (err as { statusCode: number }).statusCode
          : 500;
      const rawMessage = err instanceof Error ? err.message : "Internal error";
      const clientMessage =
        status >= 500 && status !== 503 ? "Internal server error" : rawMessage;
      log("error", "request_error", { method, urlPath, status, message: rawMessage });
      if (status === 413) {
        req.pause();
        sendJson(
          res,
          413,
          { ok: false, error: clientMessage },
          { connection: "close" },
        );
        res.once("finish", () => {
          if (!req.destroyed) req.destroy();
        });
        return;
      }
      sendJson(res, status, { ok: false, error: clientMessage });
    }
  });
}

const isMain =
  process.argv[1] &&
  fileURLToPath(import.meta.url) === process.argv[1];

if (isMain) {
  const cfg = loadConfigFromEnv();
  const server = createEngineServer(cfg);
  server.listen(cfg.port, cfg.host, () => {
    process.stdout.write(
      `${JSON.stringify({
        ts: new Date().toISOString(),
        level: "info",
        msg: "aula_local_engine_started",
        host: cfg.host,
        port: cfg.port,
        parserVersion: getParserVersion(),
        enableOcr: cfg.enableOcr,
        enableOnnxGate: cfg.enableOnnxGate,
      })}\n`,
    );
  });
  const shutdown = () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
