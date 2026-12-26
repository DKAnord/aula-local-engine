import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isSafeObjectKey, isValidIsoDate } from "./pipeline.js";
import type { EngineConfig } from "./types.js";

const MAX_BODY_BYTES = 16 * 1024 * 1024; // 16 MB for base64 PDFs/images
const VALID_TEXT_SOURCES = new Set(["prose", "post", "photo", "calendar"]);

export const LOG_RANK: Record<EngineConfig["logLevel"], number> = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
};

export function loadEngineVersion(): string {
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

export function loadConfigFromEnv(): EngineConfig {
  const here = dirname(fileURLToPath(import.meta.url));
  const rawLevel = (process.env.LOG_LEVEL ?? "info").toLowerCase();
  const logLevel: EngineConfig["logLevel"] =
    rawLevel === "error" ||
    rawLevel === "warn" ||
    rawLevel === "info" ||
    rawLevel === "debug"
      ? rawLevel
      : "info";

  const parsedConcurrency = Number.parseInt(
    process.env.OCR_MAX_CONCURRENCY ?? "1",
    10,
  );

  return {
    port: Number.parseInt(process.env.PORT ?? "8787", 10) || 8787,
    host: process.env.HOST ?? "0.0.0.0",
    enableOcr: (process.env.ENABLE_OCR ?? "true").toLowerCase() !== "false",
    enableOnnxGate:
      (process.env.ENABLE_ONNX_GATE ?? "false").toLowerCase() === "true",
    ocrMaxConcurrency: Math.max(
      1,
      Math.min(4, Number.isFinite(parsedConcurrency) ? parsedConcurrency || 1 : 1),
    ),
    modelsDir: process.env.MODELS_DIR ?? join(here, "..", "models"),
    ...(process.env.MODEL_FILE_PATH
      ? { modelFilePath: process.env.MODEL_FILE_PATH }
      : {}),
    logLevel,
  };
}

export function isOptionalString(v: unknown): v is string | undefined {
  return v === undefined || typeof v === "string";
}

export function isOptionalBoolean(v: unknown): v is boolean | undefined {
  return v === undefined || typeof v === "boolean";
}

export function isOptionalNullableString(
  v: unknown,
): v is string | null | undefined {
  return v === undefined || v === null || typeof v === "string";
}

export function isOptionalStringArray(v: unknown): v is string[] | undefined {
  return (
    v === undefined ||
    (Array.isArray(v) && v.every((item) => typeof item === "string"))
  );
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
      (obj.kind !== undefined &&
        obj.kind !== "post" &&
        obj.kind !== "message") ||
      !isOptionalString(obj.text) ||
      !isOptionalString(obj.html) ||
      !isOptionalString(obj.child) ||
      !isOptionalString(obj.publishedAt)
    ) {
      return `Invalid field types in ${field} item`;
    }
    if (obj.attachmentTexts !== undefined) {
      if (!Array.isArray(obj.attachmentTexts)) {
        return `Invalid attachmentTexts in ${field} item`;
      }
      for (const att of obj.attachmentTexts) {
        if (!att || typeof att !== "object" || Array.isArray(att)) {
          return `Invalid attachmentTexts entry in ${field} item`;
        }
        const a = att as Record<string, unknown>;
        if (
          typeof a.text !== "string" ||
          !isOptionalString(a.name) ||
          !isOptionalBoolean(a.isOcr)
        ) {
          return `Invalid attachmentTexts field types in ${field} item`;
        }
      }
    }
  }
  return null;
}

export function validateReconcileBody(
  body: Record<string, unknown>,
): string | null {
  if (!isValidIsoDate(body.today) || !Array.isArray(body.children)) {
    return "Required fields: today (YYYY-MM-DD) and children[]";
  }
  if (
    !isOptionalBoolean(body.isEveningWindow) ||
    !isOptionalBoolean(body.useOnnxGate) ||
    !isOptionalStringArray(body.checkedOutStates) ||
    !isOptionalStringArray(body.noisyPresenceStates)
  ) {
    return "Invalid top-level option types";
  }
  for (const child of body.children) {
    if (!child || typeof child !== "object" || Array.isArray(child)) {
      return "Each entry in children[] must be an object";
    }
    const c = child as Record<string, unknown>;
    if (!isSafeObjectKey(c.name)) {
      return "Each child must have a valid string name";
    }
    if (
      !isOptionalNullableString(c.presenceState) ||
      !isOptionalNullableString(c.pickedUpBy) ||
      (c.presenceCode !== undefined &&
        (typeof c.presenceCode !== "number" ||
          !Number.isFinite(c.presenceCode))) ||
      !isOptionalStringArray(c.enabledGearRules)
    ) {
      return "Invalid field types in child";
    }
    if (c.weekPlans !== undefined) {
      if (!Array.isArray(c.weekPlans)) {
        return "child.weekPlans must be an array";
      }
      for (const wp of c.weekPlans) {
        if (!wp || typeof wp !== "object" || Array.isArray(wp)) {
          return "child.weekPlans entries must be objects";
        }
        const w = wp as Record<string, unknown>;
        if (
          !isOptionalString(w.id) ||
          (w.weekKey !== undefined &&
            w.weekKey !== "denne_uge" &&
            w.weekKey !== "naeste_uge") ||
          !isOptionalString(w.text) ||
          !isOptionalString(w.html) ||
          !isOptionalString(w.isoWeek) ||
          !isOptionalString(w.provider)
        ) {
          return "Invalid field types in child.weekPlans";
        }
      }
    }
    if (
      c.timetableLessons !== undefined &&
      !Array.isArray(c.timetableLessons)
    ) {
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
        !isOptionalString(n.publishedAt) ||
        !isOptionalBoolean(n.isOcr)
      ) {
        return "Invalid field types in notes";
      }
    }
  }
  return null;
}

export function isValidParseTextBody(body: Record<string, unknown>): boolean {
  return !(
    !isValidIsoDate(body.today) ||
    !isOptionalString(body.text) ||
    !isOptionalString(body.html) ||
    !isOptionalString(body.child) ||
    (body.publishedDateIso !== undefined &&
      !isValidIsoDate(body.publishedDateIso)) ||
    !isOptionalString(body.subjectHint) ||
    !isOptionalBoolean(body.normalizeOcr) ||
    !isOptionalBoolean(body.useOnnxGate) ||
    (body.source !== undefined &&
      (typeof body.source !== "string" ||
        !VALID_TEXT_SOURCES.has(body.source))) ||
    (!body.text && !body.html)
  );
}

export function isValidParseDocumentBody(
  body: Record<string, unknown>,
): boolean {
  return !(
    !isValidIsoDate(body.today) ||
    typeof body.contentBase64 !== "string" ||
    !body.contentBase64 ||
    !isOptionalString(body.filename) ||
    !isOptionalString(body.mimeType) ||
    !isOptionalString(body.child) ||
    (body.publishedDateIso !== undefined &&
      !isValidIsoDate(body.publishedDateIso)) ||
    !isOptionalString(body.subjectHint) ||
    !isOptionalBoolean(body.useOnnxGate)
  );
}

export function sendJson(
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

export async function readJsonBody(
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

export function decodeStrictBase64(raw: string): Buffer | null {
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
