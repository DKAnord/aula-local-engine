import { describe, expect, it } from "vitest";
import {
  extractPdfTextLayer,
  LocalDocumentExtractor,
  MAX_PDF_TEXT_CHARS,
  normalizeMimeType,
  OcrQueueFullError,
  openPdfWithTimeout,
  sanitizeOcrWarning,
  Semaphore,
  sniffDocumentType,
  validateImageBounds,
} from "../src/document-ocr.js";

function buildMinimalTextPdf(text: string): Buffer {
  const escaped = text
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
  const stream = `BT\n/F1 12 Tf\n72 720 Td\n(${escaped}) Tj\nET`;
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
    "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n",
    `5 0 obj\n<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += obj;
  }
  const xrefStart = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    out += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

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
      cacheHit: false,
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
      cacheHit: false,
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

  it("normalizes parameterized MIME types and extracts HTML documents with Danish entities", async () => {
    expect(normalizeMimeType("Application/PDF; charset=utf-8")).toBe(
      "application/pdf",
    );

    const extractor = new LocalDocumentExtractor(false, 1);
    const htmlBuf = Buffer.from(
      "<script>alert(1)</script><h2>Tur</h2><p>Husk gummist&oslash;vler &amp; regnt&oslash;j p&aring; fredag.</p>",
      "utf8",
    );
    const htmlRes = await extractor.extractText(
      htmlBuf,
      "text/html; charset=utf-8",
      "document",
    );
    expect(htmlRes).toEqual({
      text: "Tur\nHusk gummistøvler & regntøj på fredag.",
      method: "plain_text",
      ocrUsed: false,
      pagesProcessed: 1,
      cacheHit: false,
    });

    const seenPaths: string[] = [];
    const ocrExtractor = new LocalDocumentExtractor(true, 1);
    const inst = ocrExtractor as unknown as {
      probeOcr: () => Promise<{ available: boolean; languages: string[] }>;
      runTesseractFile: (filePath: string) => Promise<string>;
    };
    inst.probeOcr = async () => ({ available: true, languages: ["dan"] });
    inst.runTesseractFile = async (filePath: string) => {
      seenPaths.push(filePath);
      return "Husk madpakke";
    };
    const imgRes = await ocrExtractor.extractText(
      Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
      "image/jpeg; name=flyer.jpg",
      "document",
    );
    expect(imgRes.ocrUsed).toBe(true);
    expect(seenPaths[0]).toMatch(/\.jpg$/);
  });

  it("extracts text-layer PDF via unpdf even with parameterized MIME type", async () => {
    const extractor = new LocalDocumentExtractor(false, 1);
    const pdf = buildMinimalTextPdf(
      "Husk svømmetøj og håndklæde onsdag d. 2/12 til klassetur i svømmehallen.",
    );
    const res = await extractor.extractText(
      pdf,
      "application/pdf; charset=utf-8",
      "document",
    );
    expect(res.method).toBe("pdf_text");
    expect(res.ocrUsed).toBe(false);
    expect(res.pagesProcessed).toBe(1);
    expect(res.text).toContain("svømmehallen");
  });

  it("sniffs PDF and image magic bytes for application/octet-stream while rejecting unknown binaries", async () => {
    const extractor = new LocalDocumentExtractor(false, 1);
    const pdf = buildMinimalTextPdf(
      "Husk madpakke og drikkedunk onsdag d. 2/12 til skovtur med klassen.",
    );
    const pdfRes = await extractor.extractText(
      pdf,
      "application/octet-stream",
      "document",
    );
    expect(pdfRes.method).toBe("pdf_text");
    expect(pdfRes.text).toContain("madpakke");

    expect(
      sniffDocumentType(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    ).toEqual({ kind: "image", ext: ".png" });
    expect(sniffDocumentType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toEqual({
      kind: "image",
      ext: ".jpg",
    });
    expect(
      sniffDocumentType(
        Buffer.from("RIFF\x00\x00\x00\x00WEBP", "latin1"),
      ),
    ).toEqual({ kind: "image", ext: ".webp" });

    const zipRes = await extractor.extractText(
      Buffer.from("PK\x03\x04fakezip"),
      "application/octet-stream",
      "document",
    );
    expect(zipRes.method).toBe("unsupported");
  });

  it("preserves short embedded PDF text when OCR yields empty output", async () => {
    const extractor = new LocalDocumentExtractor(true, 1);
    const inst = extractor as unknown as {
      probeOcr: () => Promise<{ available: boolean; languages: string[] }>;
      rasterizePdfToPngs: () => Promise<string[]>;
      runTesseractFile: () => Promise<string>;
    };
    inst.probeOcr = async () => ({ available: true, languages: ["dan"] });
    inst.rasterizePdfToPngs = async () => ["p-1.png"];
    inst.runTesseractFile = async () => "";

    const shortPdf = buildMinimalTextPdf("Husk madpakke fredag 4/12");
    const res = await extractor.extractText(
      shortPdf,
      "application/pdf",
      "short.pdf",
    );
    expect(res).toEqual({
      text: "Husk madpakke fredag 4/12",
      method: "pdf_text",
      ocrUsed: false,
      pagesProcessed: 1,
      cacheHit: false,
    });
  });

  it("destroys late-resolving PDF proxy on open timeout without leaking", async () => {
    let destroyed = false;
    let resolveOpen:
      | ((doc: { destroy: () => Promise<void> }) => void)
      | undefined;
    const lateOpen = new Promise<{ destroy: () => Promise<void> }>((res) => {
      resolveOpen = res;
    });

    await expect(openPdfWithTimeout(lateOpen, 15)).rejects.toThrow(
      "pdf_open_timeout",
    );
    resolveOpen?.({
      destroy: async () => {
        destroyed = true;
      },
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(destroyed).toBe(true);
  });

  it("rejects oversized PNG/JPEG/WebP/BMP dimensions before invoking tesseract", async () => {
    const makePng = (w: number, h: number): Buffer => {
      const buf = Buffer.alloc(24);
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
      buf.write("IHDR", 12, "ascii");
      buf.writeUInt32BE(w, 16);
      buf.writeUInt32BE(h, 20);
      return buf;
    };
    const makeJpeg = (w: number, h: number): Buffer => {
      const buf = Buffer.alloc(13);
      buf[0] = 0xff;
      buf[1] = 0xd8;
      buf[2] = 0xff;
      buf[3] = 0xc0; // SOF0
      buf.writeUInt16BE(9, 4);
      buf[6] = 8;
      buf.writeUInt16BE(h, 7);
      buf.writeUInt16BE(w, 9);
      return buf;
    };
    const makeWebpVp8x = (w: number, h: number): Buffer => {
      const buf = Buffer.alloc(30);
      buf.write("RIFF", 0, "ascii");
      buf.write("WEBP", 8, "ascii");
      buf.write("VP8X", 12, "ascii");
      buf.writeUIntLE(w - 1, 24, 3);
      buf.writeUIntLE(h - 1, 27, 3);
      return buf;
    };
    const makeBmp = (w: number, h: number): Buffer => {
      const buf = Buffer.alloc(26);
      buf.write("BM", 0, "ascii");
      buf.writeUInt32LE(40, 14);
      buf.writeInt32LE(w, 18);
      buf.writeInt32LE(h, 22);
      return buf;
    };

    expect(validateImageBounds(makePng(4000, 3000))).toEqual({
      ok: true,
      width: 4000,
      height: 3000,
    });
    expect(validateImageBounds(makePng(10000, 10000))).toEqual({
      ok: false,
      warning: "image_dimensions_exceeded",
    });
    expect(validateImageBounds(makeJpeg(6000, 5000))).toEqual({
      ok: false,
      warning: "image_dimensions_exceeded",
    });
    expect(validateImageBounds(makeWebpVp8x(9000, 1000))).toEqual({
      ok: false,
      warning: "image_dimensions_exceeded",
    });
    expect(validateImageBounds(makeBmp(6000, -5000))).toEqual({
      ok: false,
      warning: "image_dimensions_exceeded",
    });

    let tesseractCalls = 0;
    const extractor = new LocalDocumentExtractor(true, 1);
    const inst = extractor as unknown as {
      probeOcr: () => Promise<{ available: boolean; languages: string[] }>;
      runTesseractFile: () => Promise<string>;
    };
    inst.probeOcr = async () => ({ available: true, languages: ["dan"] });
    inst.runTesseractFile = async () => {
      tesseractCalls += 1;
      return "should not run";
    };
    const bombRes = await extractor.extractText(
      makePng(10000, 10000),
      "image/png",
      "bomb.png",
    );
    expect(bombRes).toMatchObject({
      method: "image_ocr",
      ocrUsed: false,
      pagesProcessed: 0,
      warning: "image_dimensions_exceeded",
    });
    expect(tesseractCalls).toBe(0);
  });

  it("enforces TIFF page caps, rejects cyclic IFDs, and rejects BigTIFF", () => {
    const buildTiff = (
      pages: number,
      width: number,
      height: number,
      cyclic = false,
    ): Buffer => {
      const ifdSize = 2 + 2 * 12 + 4;
      const buf = Buffer.alloc(8 + pages * ifdSize);
      buf[0] = 0x49;
      buf[1] = 0x49;
      buf.writeUInt16LE(42, 2);
      buf.writeUInt32LE(8, 4);
      for (let i = 0; i < pages; i += 1) {
        const off = 8 + i * ifdSize;
        buf.writeUInt16LE(2, off);
        // Tag 256 (ImageWidth, LONG)
        buf.writeUInt16LE(256, off + 2);
        buf.writeUInt16LE(4, off + 4);
        buf.writeUInt32LE(1, off + 6);
        buf.writeUInt32LE(width, off + 10);
        // Tag 257 (ImageLength, LONG)
        buf.writeUInt16LE(257, off + 14);
        buf.writeUInt16LE(4, off + 16);
        buf.writeUInt32LE(1, off + 18);
        buf.writeUInt32LE(height, off + 22);
        const nextOff = cyclic ? 8 : i + 1 < pages ? off + ifdSize : 0;
        buf.writeUInt32LE(nextOff, off + 26);
      }
      return buf;
    };

    expect(validateImageBounds(buildTiff(2, 1000, 1200))).toEqual({
      ok: true,
      width: 1000,
      height: 1200,
      pages: 2,
    });
    expect(validateImageBounds(buildTiff(5, 800, 800))).toEqual({
      ok: false,
      warning: "tiff_too_many_pages",
    });
    expect(validateImageBounds(buildTiff(1, 800, 800, true))).toEqual({
      ok: false,
      warning: "tiff_invalid_structure",
    });
    const bigTiff = Buffer.from([0x49, 0x49, 0x2b, 0x00, 0x08, 0x00, 0x00, 0x00]);
    expect(validateImageBounds(bigTiff)).toEqual({
      ok: false,
      warning: "tiff_invalid_structure",
    });
  });

  it("caps extracted PDF text layer length to MAX_PDF_TEXT_CHARS", async () => {
    const line = "A".repeat(500);
    const lines = Array.from({ length: 500 }, () => `(${line}) Tj\n0 -2 Td`);
    const stream = `BT\n/F1 1 Tf\n10 7900 Td\n${lines.join("\n")}\nET`;
    const objects = [
      "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
      "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
      "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 6120 7920] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
      "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n",
      `5 0 obj\n<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream\nendobj\n`,
    ];
    let out = "%PDF-1.4\n";
    const offsets: number[] = [];
    for (const obj of objects) {
      offsets.push(Buffer.byteLength(out, "latin1"));
      out += obj;
    }
    const xrefStart = Buffer.byteLength(out, "latin1");
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) {
      out += `${String(off).padStart(10, "0")} 00000 n \n`;
    }
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
    const res = await extractPdfTextLayer(Buffer.from(out, "latin1"));
    expect(res.pages).toBe(1);
    expect(res.text.length).toBe(MAX_PDF_TEXT_CHARS);
  });
});
