import { readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createEngineServer } from "../src/server.js";
import { loadConfigFromEnv } from "../src/server-helpers.js";

const HERE = dirname(fileURLToPath(import.meta.url));

describe("aula-local-engine HTTP server", () => {
  const server = createEngineServer({
    port: 0,
    host: "127.0.0.1",
    enableOcr: false,
    enableOnnxGate: false,
    ocrMaxConcurrency: 1,
    modelsDir: join(HERE, "..", "models"),
    logLevel: "error",
  });
  let baseUrl = "";
  let port = 0;

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    port = addr.port;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeIdleConnections();
    });
  });

  it("responds on GET /health with package.json version, parser version and capability flags", async () => {
    const pkg = JSON.parse(
      readFileSync(join(HERE, "..", "package.json"), "utf8"),
    ) as { version: string };
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as Record<string, unknown>;
    expect(data.ok).toBe(true);
    expect(data.engine).toBe("aula-local-engine");
    expect(data.version).toBe(pkg.version);
    expect(typeof data.parserVersion).toBe("string");
  });

  it("reconciles children, week plans, and posts via POST /v1/reconcile", async () => {
    const res = await fetch(`${baseUrl}/v1/reconcile`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        isEveningWindow: false,
        children: [
          {
            name: "Alma",
            weekPlans: [
              {
                weekKey: "denne_uge",
                isoWeek: "2026-W49",
                text: "",
                html: "<p>Husk madpakke og svømmetøj onsdag d. 2/12.</p>",
              },
            ],
          },
        ],
        posts: [
          {
            id: "10",
            kind: "post",
            child: "Alma",
            title: "Betaling",
            text: "",
            html: "<p>Indbetal 75 kr på MobilePay Box 1234AB senest fredag 4/12.</p>",
          },
        ],
      }),
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      husk: Array<{ date: string | null }>;
      parentTasks: Array<{ amountDkk?: number }>;
      postSummaries: Array<{ id: string; relevant: boolean }>;
    };
    expect(data.ok).toBe(true);
    expect(data.husk.some((a) => a.date === "2026-12-02")).toBe(true);
    expect(data.parentTasks.some((a) => a.amountDkk === 75)).toBe(true);
    expect(data.postSummaries[0]?.relevant).toBe(true);
  });

  it("rolls over activeDay on evening window even when children[] is empty", async () => {
    const res = await fetch(`${baseUrl}/v1/reconcile`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        isEveningWindow: true,
        children: [],
      }),
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean; activeDay: string };
    expect(data.ok).toBe(true);
    expect(data.activeDay).toBe("2026-12-02");
  });

  it("parses plain text via POST /v1/parse/text, falls back from empty text to html, and survives out-of-range HTML entities", async () => {
    const bad = await fetch(`${baseUrl}/v1/parse/text`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "mangler dato" }),
    });
    expect(bad.status).toBe(400);

    const ok = await fetch(`${baseUrl}/v1/parse/text`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        child: "Alma",
        text: "",
        html: "<p>&#99999999; &#x110000; &#55296; Husk svømmetøj og håndklæde onsdag d. 2/12.</p>",
      }),
    });
    expect(ok.status).toBe(200);
    const data = (await ok.json()) as {
      ok: boolean;
      husk: Array<{ date: string | null }>;
    };
    expect(data.ok).toBe(true);
    expect(data.husk.some((a) => a.date === "2026-12-02")).toBe(true);
  });

  it("rejects malformed JSON, non-object JSON, invalid calendar dates, bad base64, and unknown routes", async () => {
    const malformed = await fetch(`${baseUrl}/v1/reconcile`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not valid json",
    });
    expect(malformed.status).toBe(400);

    for (const raw of ["null", "[]", '"str"', "123"]) {
      const nonObj = await fetch(`${baseUrl}/v1/reconcile`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: raw,
      });
      expect(nonObj.status, `body=${raw}`).toBe(400);
    }

    for (const badDate of ["2026-99-99", "2026-02-30", "2025-02-29"]) {
      const badDateRes = await fetch(`${baseUrl}/v1/reconcile`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ today: badDate, children: [] }),
      });
      expect(badDateRes.status, `date=${badDate}`).toBe(400);
    }

    const badB64 = await fetch(`${baseUrl}/v1/parse/document`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        filename: "bad.txt",
        mimeType: "text/plain",
        contentBase64: "!!!not-valid-base64!!!",
      }),
    });
    expect(badB64.status).toBe(400);

    const notFound = await fetch(`${baseUrl}/v1/does-not-exist`);
    expect(notFound.status).toBe(404);
  });

  it("returns 413 with Connection: close for payloads exceeding 16 MB", async () => {
    const oversized = Buffer.alloc(16 * 1024 * 1024 + 4096, 0x61);
    const result = await new Promise<{
      statusCode: number | undefined;
      connection: string | undefined;
      body: string;
    }>((resolve, reject) => {
      const req = httpRequest(
        {
          hostname: "127.0.0.1",
          port,
          path: "/v1/parse/text",
          method: "POST",
          headers: {
            "content-type": "application/json",
            "content-length": oversized.length,
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () => {
            resolve({
              statusCode: res.statusCode,
              connection: res.headers.connection,
              body: Buffer.concat(chunks).toString("utf8"),
            });
          });
        },
      );
      req.on("error", (err) => {
        // If socket closes after 413 response while client still writes, ignore EPIPE/ECONNRESET
        if (
          "code" in err &&
          (err.code === "EPIPE" || err.code === "ECONNRESET")
        ) {
          return;
        }
        reject(err);
      });
      req.end(oversized);
    });
    expect(result.statusCode).toBe(413);
    expect(result.connection).toBe("close");
    expect(JSON.parse(result.body)).toMatchObject({ ok: false });
  });

  it("extracts actions from plain-text base64 via POST /v1/parse/document", async () => {
    const content = Buffer.from(
      "Juleafslutning fredag d. 18/12 kl. 13:00-15:00. Husk nissehue!",
      "utf8",
    ).toString("base64");
    const res = await fetch(`${baseUrl}/v1/parse/document`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        child: "Alma",
        filename: "seddel.txt",
        mimeType: "text/plain",
        contentBase64: content,
      }),
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      extraction: { method: string };
      actions: Array<{ date: string | null }>;
    };
    expect(data.ok).toBe(true);
    expect(data.extraction.method).toBe("plain_text");
    expect(data.actions.some((a) => a.date === "2026-12-18")).toBe(true);
  });

  it("handles parameterized text/html and sniffed PDF documents via POST /v1/parse/document", async () => {
    const htmlB64 = Buffer.from(
      "<p>Husk sv&oslash;mmet&oslash;j og h&aring;ndkl&aelig;de onsdag d. 2/12.</p>",
      "utf8",
    ).toString("base64");
    const htmlRes = await fetch(`${baseUrl}/v1/parse/document`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        child: "Alma",
        mimeType: "text/html; charset=utf-8",
        contentBase64: htmlB64,
      }),
    });
    expect(htmlRes.status).toBe(200);
    const htmlData = (await htmlRes.json()) as {
      ok: boolean;
      extraction: { method: string };
      husk: Array<{ date: string | null }>;
    };
    expect(htmlData.ok).toBe(true);
    expect(htmlData.extraction.method).toBe("plain_text");
    expect(htmlData.husk.some((a) => a.date === "2026-12-02")).toBe(true);

    // Minimal valid PDF 1.4 with > 40 non-whitespace chars and omitted mimeType/filename
    const stream =
      "BT\n/F1 12 Tf\n72 720 Td\n(Husk madpakke og drikkedunk fredag d. 4/12 til skovtur med klassen.) Tj\nET";
    const objs = [
      "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
      "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
      "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
      "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
      `5 0 obj\n<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream\nendobj\n`,
    ];
    let pdfStr = "%PDF-1.4\n";
    const offs: number[] = [];
    for (const o of objs) {
      offs.push(Buffer.byteLength(pdfStr, "latin1"));
      pdfStr += o;
    }
    const xrefPos = Buffer.byteLength(pdfStr, "latin1");
    pdfStr += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (const off of offs) {
      pdfStr += `${String(off).padStart(10, "0")} 00000 n \n`;
    }
    pdfStr += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

    const pdfRes = await fetch(`${baseUrl}/v1/parse/document`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        child: "Alma",
        contentBase64: Buffer.from(pdfStr, "latin1").toString("base64"),
      }),
    });
    expect(pdfRes.status).toBe(200);
    const pdfData = (await pdfRes.json()) as {
      ok: boolean;
      extraction: { method: string };
      husk: Array<{ date: string | null }>;
    };
    expect(pdfData.ok).toBe(true);
    expect(pdfData.extraction.method).toBe("pdf_text");
    expect(pdfData.husk.some((a) => a.date === "2026-12-04")).toBe(true);
  });

  it("returns HTTP 400 for wrong field types and forbidden prototype keys", async () => {
    const badTextType = await fetch(`${baseUrl}/v1/parse/text`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ today: "2026-12-01", text: 12345 }),
    });
    expect(badTextType.status).toBe(400);

    const badDocMeta = await fetch(`${baseUrl}/v1/parse/document`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        filename: 99,
        mimeType: ["text/plain"],
        contentBase64: Buffer.from("Husk madpakke", "utf8").toString("base64"),
      }),
    });
    expect(badDocMeta.status).toBe(400);

    const badChildName = await fetch(`${baseUrl}/v1/reconcile`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        children: [{ name: "__proto__" }],
      }),
    });
    expect(badChildName.status).toBe(400);

    const badPostTitle = await fetch(`${baseUrl}/v1/reconcile`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        children: [{ name: "Alma" }],
        posts: [{ id: "1", kind: "post", title: 42, text: "Hej" }],
      }),
    });
    expect(badPostTitle.status).toBe(400);
  });

  it("returns HTTP 400 for invalid publishedDateIso and malformed reconcile options/attachments", async () => {
    for (const badPub of ["2026-02-30", "12/12/2026"]) {
      const textRes = await fetch(`${baseUrl}/v1/parse/text`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          today: "2026-12-01",
          text: "Husk madpakke",
          publishedDateIso: badPub,
        }),
      });
      expect(textRes.status, `parse/text publishedDateIso=${badPub}`).toBe(400);

      const docRes = await fetch(`${baseUrl}/v1/parse/document`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          today: "2026-12-01",
          filename: "note.txt",
          mimeType: "text/plain",
          contentBase64: Buffer.from("Husk madpakke", "utf8").toString("base64"),
          publishedDateIso: badPub,
        }),
      });
      expect(docRes.status, `parse/document publishedDateIso=${badPub}`).toBe(400);
    }

    const malformedPayloads: Array<{ label: string; body: Record<string, unknown> }> = [
      {
        label: "non-array attachmentTexts",
        body: {
          today: "2026-12-01",
          children: [{ name: "Alma" }],
          posts: [{ id: "1", title: "Hej", attachmentTexts: "bad" }],
        },
      },
      {
        label: "invalid attachmentTexts entry",
        body: {
          today: "2026-12-01",
          children: [{ name: "Alma" }],
          posts: [{ id: "1", title: "Hej", attachmentTexts: [{ text: 123 }] }],
        },
      },
      {
        label: "numeric presenceState",
        body: {
          today: "2026-12-01",
          children: [{ name: "Alma", presenceState: 42 }],
        },
      },
      {
        label: "non-array checkedOutStates",
        body: {
          today: "2026-12-01",
          checkedOutStates: "Hentet",
          children: [{ name: "Alma" }],
        },
      },
      {
        label: "invalid post kind",
        body: {
          today: "2026-12-01",
          children: [{ name: "Alma" }],
          posts: [{ id: "1", kind: "invalid", title: "Hej" }],
        },
      },
      {
        label: "non-boolean note.isOcr",
        body: {
          today: "2026-12-01",
          children: [{ name: "Alma" }],
          notes: [{ id: "n1", text: "Husk madpakke", isOcr: "yes" }],
        },
      },
      {
        label: "invalid weekPlan weekKey",
        body: {
          today: "2026-12-01",
          children: [
            {
              name: "Alma",
              weekPlans: [{ weekKey: "sidste_uge", text: "Hej" }],
            },
          ],
        },
      },
    ];

    for (const tc of malformedPayloads) {
      const res = await fetch(`${baseUrl}/v1/reconcile`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(tc.body),
      });
      expect(res.status, tc.label).toBe(400);
    }
  });

  it("handles non-ISO publishedAt in /v1/reconcile gracefully without crashing", async () => {
    const res = await fetch(`${baseUrl}/v1/reconcile`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        children: [{ name: "Alma", presenceState: null, pickedUpBy: null }],
        posts: [
          {
            id: "bad-pub",
            kind: "post",
            child: "Alma",
            publishedAt: "12/12/2026",
            title: "Aflysning",
            text: "Idræt er aflyst i morgen.",
          },
        ],
      }),
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean };
    expect(data.ok).toBe(true);
  });

  it("clamps out-of-range ocrMaxConcurrency on GET /health", async () => {
    for (const [configured, expected] of [
      [99, 4],
      [0, 1],
    ] as const) {
      const srv = createEngineServer({
        port: 0,
        host: "127.0.0.1",
        enableOcr: false,
        enableOnnxGate: false,
        ocrMaxConcurrency: configured,
        modelsDir: join(HERE, "..", "models"),
        logLevel: "error",
      });
      await new Promise<void>((resolve) => {
        srv.listen(0, "127.0.0.1", () => resolve());
      });
      try {
        const addr = srv.address() as AddressInfo;
        const res = await fetch(`http://127.0.0.1:${addr.port}/health`);
        expect(res.status).toBe(200);
        const data = (await res.json()) as {
          ocr: { maxConcurrency: number };
        };
        expect(data.ocr.maxConcurrency).toBe(expected);
      } finally {
        await new Promise<void>((resolve) => {
          srv.close(() => resolve());
          srv.closeIdleConnections();
        });
      }
    }
  });

  it("blocks non-JSON Content-Type (415), cross-origin Origin headers (403), missing weekKey, and oversized children[]", async () => {
    const plainPost = await fetch(`${baseUrl}/v1/parse/text`, {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({ today: "2026-12-01", text: "Husk madpakke" }),
    });
    expect(plainPost.status).toBe(415);

    const noCtPost = await fetch(`${baseUrl}/v1/parse/text`, {
      method: "POST",
      body: JSON.stringify({ today: "2026-12-01", text: "Husk madpakke" }),
    });
    expect(noCtPost.status).toBe(415);

    const csrfPost = await fetch(`${baseUrl}/v1/reconcile`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://evil.example",
      },
      body: JSON.stringify({ today: "2026-12-01", children: [] }),
    });
    expect(csrfPost.status).toBe(403);

    const missingWeekKey = await fetch(`${baseUrl}/v1/reconcile`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        children: [{ name: "Alma", weekPlans: [{ text: "Ugeplan" }] }],
      }),
    });
    expect(missingWeekKey.status).toBe(400);

    const tooManyChildren = await fetch(`${baseUrl}/v1/reconcile`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        today: "2026-12-01",
        children: Array.from({ length: 21 }, (_, i) => ({ name: `Barn${i}` })),
      }),
    });
    expect(tooManyChildren.status).toBe(400);
  });

  it("enforces optional Bearer apiToken on POST /v1/* while keeping GET /health open", async () => {
    const authSrv = createEngineServer({
      port: 0,
      host: "127.0.0.1",
      enableOcr: false,
      enableOnnxGate: false,
      ocrMaxConcurrency: 1,
      modelsDir: join(HERE, "..", "models"),
      apiToken: "super-secret-test-token",
      logLevel: "error",
    });
    await new Promise<void>((resolve) => {
      authSrv.listen(0, "127.0.0.1", () => resolve());
    });
    try {
      const addr = authSrv.address() as AddressInfo;
      const authBase = `http://127.0.0.1:${addr.port}`;

      const health = await fetch(`${authBase}/health`);
      expect(health.status).toBe(200);

      const unauth = await fetch(`${authBase}/v1/parse/text`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ today: "2026-12-01", text: "Husk madpakke" }),
      });
      expect(unauth.status).toBe(401);
      expect(unauth.headers.get("www-authenticate")).toContain("Bearer");

      const wrong = await fetch(`${authBase}/v1/parse/text`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer wrong-token",
        },
        body: JSON.stringify({ today: "2026-12-01", text: "Husk madpakke" }),
      });
      expect(wrong.status).toBe(401);

      const ok = await fetch(`${authBase}/v1/parse/text`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer super-secret-test-token",
        },
        body: JSON.stringify({ today: "2026-12-01", text: "Husk madpakke" }),
      });
      expect(ok.status).toBe(200);
    } finally {
      await new Promise<void>((resolve) => {
        authSrv.close(() => resolve());
        authSrv.closeIdleConnections();
      });
    }
  });

  it("defaults loadConfigFromEnv().enableOnnxGate to true and respects ENABLE_ONNX_GATE=false", () => {
    const prev = process.env.ENABLE_ONNX_GATE;
    try {
      delete process.env.ENABLE_ONNX_GATE;
      expect(loadConfigFromEnv().enableOnnxGate).toBe(true);
      process.env.ENABLE_ONNX_GATE = "false";
      expect(loadConfigFromEnv().enableOnnxGate).toBe(false);
    } finally {
      if (prev === undefined) {
        delete process.env.ENABLE_ONNX_GATE;
      } else {
        process.env.ENABLE_ONNX_GATE = prev;
      }
    }
  });
});
