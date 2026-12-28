import { createServer, type Server } from "node:http";
import { fileURLToPath } from "node:url";
import { LocalDocumentExtractor } from "./document-ocr.js";
import { OnnxGateRunner } from "./onnx-gate.js";
import {
  getParserVersion,
  runParseTextPipeline,
  runReconcilePipeline,
} from "./pipeline.js";
import {
  checkPostRequestSecurity,
  decodeStrictBase64,
  isValidParseDocumentBody,
  isValidParseTextBody,
  LOG_RANK,
  loadConfigFromEnv,
  loadEngineVersion,
  readJsonBody,
  sendJson,
  validateReconcileBody,
} from "./server-helpers.js";
import type {
  EngineConfig,
  EngineMetrics,
  HealthResponse,
  ParseDocumentRequest,
  ParseTextRequest,
  ReconcileRequest,
} from "./types.js";

const ENGINE_VERSION = loadEngineVersion();

export function createEngineServer(config: EngineConfig): Server {
  const ocrMaxConcurrency = Math.max(
    1,
    Math.min(4, Math.floor(config.ocrMaxConcurrency) || 1),
  );
  const docExtractor = new LocalDocumentExtractor(
    config.enableOcr,
    ocrMaxConcurrency,
  );
  const onnxRunner = new OnnxGateRunner(
    config.modelsDir,
    config.enableOnnxGate,
    config.modelFilePath,
  );
  const metrics: EngineMetrics = {
    requests: 0,
    ocrJobs: 0,
    cacheHits: 0,
  };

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

  const server = createServer(async (req, res) => {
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
            maxConcurrency: ocrMaxConcurrency,
          },
          onnxGate: await onnxRunner.getStatusAsync(),
          metrics: { ...metrics },
        };
        sendJson(res, 200, payload);
        return;
      }

      if (
        method === "POST" &&
        (urlPath === "/v1/reconcile" ||
          urlPath === "/v1/parse/text" ||
          urlPath === "/v1/parse/document")
      ) {
        const secErr = checkPostRequestSecurity(req, config.apiToken);
        if (secErr) {
          sendJson(res, secErr.status, { ok: false, error: secErr.error }, secErr.headers);
          return;
        }
      }

      if (method === "POST" && urlPath === "/v1/reconcile") {
        metrics.requests += 1;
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
        metrics.requests += 1;
        const body = await readJsonBody(req);
        if (!isValidParseTextBody(body)) {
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
        metrics.requests += 1;
        const body = await readJsonBody(req);
        if (!isValidParseDocumentBody(body)) {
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
        if (extracted.cacheHit) {
          metrics.cacheHits += 1;
        } else if (extracted.ocrUsed) {
          metrics.ocrJobs += 1;
        }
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
          cacheHit: extracted.cacheHit,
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
            cacheHit: extracted.cacheHit,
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
      log("error", "request_error", {
        method,
        urlPath,
        status,
        message: rawMessage,
      });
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
  server.headersTimeout = 15_000;
  server.requestTimeout = 90_000;
  server.keepAliveTimeout = 10_000;
  return server;
}

const isMain =
  process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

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
