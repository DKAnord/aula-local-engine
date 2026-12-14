import { describe, expect, it } from "vitest";
import {
  LocalDocumentExtractor,
  OcrQueueFullError,
  sanitizeOcrWarning,
  Semaphore,
} from "../src/document-ocr.js";

describe("LocalDocumentExtractor", () => {
  it("extracts trimmed UTF-8 plain text directly", async () => {
    const extractor = new LocalDocumentExtractor(false, 1);
    const res = await extractor.extractText(
      Buffer.from("  Husk madpakke fredag d. 4/12.  ", "utf8"),
      "text/plain",
      "note.txt",
    );
    expect(res).toEqual({
      text: "Husk madpakke fredag d. 4/12.",
      method: "plain_text",
      ocrUsed: false,
      pagesProcessed: 1,
    });
  });

  it("handles corrupt PDF gracefully when OCR is disabled", async () => {
    const extractor = new LocalDocumentExtractor(false, 1);
    const res = await extractor.extractText(
      Buffer.from("%PDF-1.4\nnot-actually-valid-pdf-bytes", "utf8"),
      "application/pdf",
      "corrupt.pdf",
    );
    expect(res.method).toBe("pdf_text");
    expect(res.ocrUsed).toBe(false);
    expect(res.text).toBe("");
    expect(res.warning).toBe("pdf_has_no_text_layer_and_ocr_disabled");
  });

  it("returns ocr_disabled warning for image inputs when OCR is disabled", async () => {
    const extractor = new LocalDocumentExtractor(false, 1);
    const res = await extractor.extractText(
      Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      "image/png",
      "seddel.png",
    );
    expect(res).toEqual({
      text: "",
      method: "image_ocr",
      ocrUsed: false,
      pagesProcessed: 0,
      warning: "ocr_disabled",
    });
  });

  it("returns unsupported result for unknown MIME types and extensions", async () => {
    const extractor = new LocalDocumentExtractor(false, 1);
    const res = await extractor.extractText(
      Buffer.from("PK\x03\x04fakezip"),
      "application/zip",
      "archive.zip",
    );
    expect(res.method).toBe("unsupported");
    expect(res.ocrUsed).toBe(false);
    expect(res.pagesProcessed).toBe(0);
    expect(res.warning).toContain("Unsupported");
  });

  it("rejects excess concurrent OCR requests with OcrQueueFullError (HTTP 503)", async () => {
    const extractor = new LocalDocumentExtractor(true, 1, 0);
    let releaseFirst: (() => void) | undefined;
    const firstStarted = new Promise<void>((resolve) => {
      const inst = extractor as unknown as {
        probeOcr: () => Promise<{ available: boolean; languages: string[] }>;
        runTesseractFile: () => Promise<string>;
      };
      inst.probeOcr = async () => ({ available: true, languages: ["dan"] });
      inst.runTesseractFile = async () => {
        resolve();
        await new Promise<void>((r) => {
          releaseFirst = r;
        });
        return "Husk madpakke";
      };
    });

    const first = extractor.extractText(
      Buffer.from([0x89, 0x50, 0x4e, 0x47]),
      "image/png",
      "a.png",
    );
    await firstStarted;

    await expect(
      extractor.extractText(
        Buffer.from([0x89, 0x50, 0x4e, 0x47]),
        "image/png",
        "b.png",
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof OcrQueueFullError && err.statusCode === 503,
    );

    releaseFirst?.();
    const res = await first;
    expect(res.ocrUsed).toBe(true);
    expect(res.text).toBe("Husk madpakke");
  });

  it("hands off semaphore slots directly without exceeding max concurrency on synchronous arrival", async () => {
    const sem = new Semaphore(1, 8);
    let active = 0;
    let peakActive = 0;
    let releaseFirst: (() => void) | undefined;
    const order: string[] = [];

    const p1 = sem.run(async () => {
      active += 1;
      peakActive = Math.max(peakActive, active);
      order.push("start:1");
      await new Promise<void>((resolve) => {
        releaseFirst = resolve;
      });
      order.push("end:1");
      active -= 1;
    });

    const p2 = sem.run(async () => {
      active += 1;
      peakActive = Math.max(peakActive, active);
      order.push("start:2");
      await Promise.resolve();
      order.push("end:2");
      active -= 1;
    });

    // Release task 1 and synchronously enqueue task 3 before task 2's microtask resumes
    releaseFirst?.();
    const p3 = sem.run(async () => {
      active += 1;
      peakActive = Math.max(peakActive, active);
      order.push("start:3");
      await Promise.resolve();
      order.push("end:3");
      active -= 1;
    });

    await Promise.all([p1, p2, p3]);
    expect(peakActive).toBe(1);
    expect(order).toEqual([
      "start:1",
      "end:1",
      "start:2",
      "end:2",
      "start:3",
      "end:3",
    ]);
  });

  it("strips temporary OCR directory paths from error warnings", () => {
    const warning = sanitizeOcrWarning(
      new Error(
        "Command failed: pdftoppm /tmp/aula-pdf-ocr-Ab12Cd/input.pdf /tmp/aula-pdf-ocr-Ab12Cd/p",
      ),
      "/tmp/aula-pdf-ocr-Ab12Cd",
    );
    expect(warning).not.toContain("/tmp/aula-pdf-ocr");
    expect(warning).toContain("<tmp>");
  });
});
