import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createEngineServer } from "../src/server.js";

const HERE = dirname(fileURLToPath(import.meta.url));

describe("POST /v1/parse/document LRU cacheHit & GET /health zero-PII metrics", () => {
  let fakeBinDir = "";
  let prevPath = "";
  let baseUrl = "";
  let server: ReturnType<typeof createEngineServer>;

  beforeAll(async () => {
    fakeBinDir = await mkdtemp(join(tmpdir(), "aula-fake-ocr-"));
    const tesseractScript = [
      "#!/usr/bin/env sh",
      'if [ "$1" = "--list-langs" ]; then',
      '  printf "List of available languages (1):\\ndan\\n"',
      "  exit 0",
      "fi",
      'printf "Fredag d. 18/12 kl. 13:00-15:00. Husk nissehue!\\n"',
    ].join("\n");
    const scriptPath = join(fakeBinDir, "tesseract");
    await writeFile(scriptPath, tesseractScript, "utf8");
    await chmod(scriptPath, 0o755);

    prevPath = process.env.PATH ?? "";
    process.env.PATH = `${fakeBinDir}:${prevPath}`;

    server = createEngineServer({
      port: 0,
      host: "127.0.0.1",
      enableOcr: true,
      enableOnnxGate: false,
      ocrMaxConcurrency: 1,
      modelsDir: join(HERE, "..", "models"),
      logLevel: "error",
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    process.env.PATH = prevPath;
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeIdleConnections();
    });
    if (fakeBinDir) {
      await rm(fakeBinDir, { recursive: true, force: true });
    }
  });

  it("tracks cumulative zero-PII requests, ocrJobs, and cacheHits without counting /health polls", async () => {
    const h0 = (await (await fetch(`${baseUrl}/health`)).json()) as {
      ok: boolean;
      metrics: { requests: number; ocrJobs: number; cacheHits: number };
    };
    expect(h0.ok).toBe(true);
    expect(h0.metrics).toEqual({ requests: 0, ocrJobs: 0, cacheHits: 0 });

    // Polling /health again must not increment requests
    const h0Again = (await (await fetch(`${baseUrl}/health`)).json()) as {
      metrics: { requests: number; ocrJobs: number; cacheHits: number };
    };
    expect(h0Again.metrics).toEqual({ requests: 0, ocrJobs: 0, cacheHits: 0 });

    const pngB64 = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]).toString("base64");

    // 1st OCR document request -> cache miss, runs OCR job
    const r1 = await fetch(`${baseUrl}/v1/parse/document`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        child: "Alma",
        filename: "flyer.png",
        mimeType: "image/png",
        contentBase64: pngB64,
      }),
    });
    expect(r1.status).toBe(200);
    const d1 = (await r1.json()) as {
      ok: boolean;
      extraction: { method: string; ocrUsed: boolean; cacheHit: boolean };
      actions: Array<{ date: string | null }>;
    };
    expect(d1.extraction).toMatchObject({
      method: "image_ocr",
      ocrUsed: true,
      cacheHit: false,
    });
    expect(d1.actions.some((a) => a.date === "2026-12-18")).toBe(true);

    const h1 = (await (await fetch(`${baseUrl}/health`)).json()) as {
      metrics: { requests: number; ocrJobs: number; cacheHits: number };
    };
    expect(h1.metrics).toEqual({ requests: 1, ocrJobs: 1, cacheHits: 0 });

    // 2nd identical PNG bytes -> SHA-256 LRU cache hit, zero extra OCR job
    const r2 = await fetch(`${baseUrl}/v1/parse/document`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        child: "Alma",
        mimeType: "application/octet-stream",
        contentBase64: pngB64,
      }),
    });
    expect(r2.status).toBe(200);
    const d2 = (await r2.json()) as {
      extraction: { method: string; ocrUsed: boolean; cacheHit: boolean };
      actions: Array<{ date: string | null }>;
    };
    expect(d2.extraction).toMatchObject({
      method: "image_ocr",
      ocrUsed: true,
      cacheHit: true,
    });
    expect(d2.actions.some((a) => a.date === "2026-12-18")).toBe(true);

    // 3rd request: plain-text document miss + 4th request: plain-text cache hit
    const txtB64 = Buffer.from(
      "Husk madpakke fredag d. 4/12.",
      "utf8",
    ).toString("base64");
    const r3 = await fetch(`${baseUrl}/v1/parse/document`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        mimeType: "text/plain",
        contentBase64: txtB64,
      }),
    });
    expect(((await r3.json()) as { extraction: { cacheHit: boolean } }).extraction.cacheHit).toBe(false);

    const r4 = await fetch(`${baseUrl}/v1/parse/document`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        mimeType: "text/plain",
        contentBase64: txtB64,
      }),
    });
    expect(((await r4.json()) as { extraction: { cacheHit: boolean } }).extraction.cacheHit).toBe(true);

    const healthRaw = await (await fetch(`${baseUrl}/health`)).text();
    expect(healthRaw).not.toContain("Alma");
    expect(healthRaw).not.toContain("flyer.png");
    expect(healthRaw).not.toContain("nissehue");
    const hFinal = JSON.parse(healthRaw) as {
      metrics: { requests: number; ocrJobs: number; cacheHits: number };
    };
    expect(hFinal.metrics).toEqual({
      requests: 4,
      ocrJobs: 1,
      cacheHits: 2,
    });
  });
});
