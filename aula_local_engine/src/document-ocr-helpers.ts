import { tmpdir } from "node:os";

export const DEFAULT_MAX_OCR_QUEUE = 8;
export const MAX_PDF_TEXT_PAGES = 8;
export const MAX_PDF_TEXT_CHARS = 200_000;
export const PDF_TEXT_TIMEOUT_MS = 10_000;

export interface PdfPageLike {
  getTextContent: () => Promise<{
    items: Array<{ str?: string; hasEOL?: boolean }>;
  }>;
  cleanup?: () => void;
}

export interface PdfProxyLike {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPageLike>;
  destroy: () => Promise<void>;
}

export async function extractPdfTextLayer(
  buffer: Buffer,
): Promise<{ text: string; pages: number }> {
  let text = "";
  let pages = 0;
  let pdf: PdfProxyLike | null = null;
  try {
    const deadline = Date.now() + PDF_TEXT_TIMEOUT_MS;
    const { getDocumentProxy } = await import("unpdf");
    const loadedPdf = (await openPdfWithTimeout(
      getDocumentProxy(new Uint8Array(buffer)),
      deadline - Date.now(),
    )) as unknown as PdfProxyLike;
    pdf = loadedPdf;
    const maxPages = Math.min(loadedPdf.numPages, MAX_PDF_TEXT_PAGES);
    const pageTexts: string[] = [];
    let totalChars = 0;
    for (let pageNum = 1; pageNum <= maxPages; pageNum += 1) {
      const page = await withTimeout(
        loadedPdf.getPage(pageNum),
        deadline - Date.now(),
        "pdf_page",
      );
      let hitLimit = false;
      try {
        const content = await withTimeout(
          page.getTextContent(),
          deadline - Date.now(),
          "pdf_text",
        );
        const parts: string[] = [];
        let pageChars = 0;
        const remaining = MAX_PDF_TEXT_CHARS - totalChars;
        for (const item of content.items) {
          if (item.str == null) continue;
          const chunk = `${item.str}${item.hasEOL ? "\n" : ""}`;
          if (pageChars + chunk.length >= remaining) {
            const sliceLen = Math.max(0, remaining - pageChars);
            if (sliceLen > 0) {
              parts.push(chunk.slice(0, sliceLen));
              pageChars += sliceLen;
            }
            hitLimit = true;
            break;
          }
          parts.push(chunk);
          pageChars += chunk.length;
        }
        const pageStr = parts.join("").trim();
        if (pageStr) {
          pageTexts.push(pageStr);
          // Account for inter-page "\n\n" separator conservatively
          totalChars += pageStr.length + (pageTexts.length > 1 ? 2 : 0);
        }
        pages += 1;
      } finally {
        page.cleanup?.();
      }
      if (hitLimit || totalChars >= MAX_PDF_TEXT_CHARS) {
        break;
      }
    }
    text = pageTexts.join("\n\n").trim();
    if (text.length > MAX_PDF_TEXT_CHARS) {
      text = text.slice(0, MAX_PDF_TEXT_CHARS);
    }
  } catch {
    text = "";
  } finally {
    if (pdf) {
      await pdf.destroy().catch(() => {});
    }
  }
  return { text, pages };
}

export const IMAGE_EXTS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".bmp",
  ".tif",
  ".tiff",
]);

export const IMAGE_MIME_TO_EXT: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/webp": ".webp",
  "image/bmp": ".bmp",
  "image/tiff": ".tif",
};

export interface DocumentTextResult {
  text: string;
  method: "pdf_text" | "pdf_ocr" | "image_ocr" | "plain_text" | "unsupported";
  ocrUsed: boolean;
  pagesProcessed: number;
  cacheHit: boolean;
  warning?: string;
}

export function normalizeMimeType(mimeType: string): string {
  return (mimeType || "").split(";")[0]?.trim().toLowerCase() ?? "";
}

export function sniffDocumentType(
  buffer: Buffer,
): { kind: "pdf" } | { kind: "image"; ext: string } | null {
  if (
    buffer.length >= 5 &&
    buffer.subarray(0, 5).toString("ascii") === "%PDF-"
  ) {
    return { kind: "pdf" };
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0xef &&
    buffer[1] === 0xbb &&
    buffer[2] === 0xbf &&
    buffer.subarray(3, 8).toString("ascii") === "%PDF-"
  ) {
    return { kind: "pdf" };
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { kind: "image", ext: ".png" };
  }
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { kind: "image", ext: ".jpg" };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { kind: "image", ext: ".webp" };
  }
  if (
    buffer.length >= 4 &&
    ((buffer[0] === 0x49 &&
      buffer[1] === 0x49 &&
      buffer[2] === 0x2a &&
      buffer[3] === 0x00) ||
      (buffer[0] === 0x4d &&
        buffer[1] === 0x4d &&
        buffer[2] === 0x00 &&
        buffer[3] === 0x2a))
  ) {
    return { kind: "image", ext: ".tif" };
  }
  if (
    buffer.length >= 14 &&
    buffer[0] === 0x42 &&
    buffer[1] === 0x4d &&
    buffer[6] === 0x00 &&
    buffer[7] === 0x00 &&
    buffer[8] === 0x00 &&
    buffer[9] === 0x00
  ) {
    return { kind: "image", ext: ".bmp" };
  }
  return null;
}

export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  if (ms <= 0) return Promise.reject(new Error(`${label}_timeout`));
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label}_timeout`)), ms);
    timer.unref?.();
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function openPdfWithTimeout<
  T extends { destroy: () => Promise<void> },
>(openPromise: Promise<T>, timeoutMs: number): Promise<T> {
  let adopted = false;
  try {
    const doc = await withTimeout(openPromise, timeoutMs, "pdf_open");
    adopted = true;
    return doc;
  } finally {
    if (!adopted) {
      openPromise.then(
        (doc) => {
          void doc.destroy().catch(() => {});
        },
        () => {},
      );
    }
  }
}

export class OcrQueueFullError extends Error {
  readonly statusCode = 503;

  constructor(message = "OCR queue full, try again later") {
    super(message);
    this.name = "OcrQueueFullError";
  }
}

export class Semaphore {
  private active = 0;
  private readonly queue: Array<() => void> = [];

  constructor(
    private readonly max: number,
    private readonly maxQueue = DEFAULT_MAX_OCR_QUEUE,
  ) {}

  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) {
      if (this.queue.length >= this.maxQueue) {
        throw new OcrQueueFullError();
      }
      await new Promise<void>((resolve) => this.queue.push(resolve));
      // Slot was handed off directly from the releasing holder; `active` stays accounted for.
    } else {
      this.active += 1;
    }
    try {
      return await fn();
    } finally {
      const next = this.queue.shift();
      if (next) {
        next();
      } else {
        this.active -= 1;
      }
    }
  }
}

export function sanitizeOcrWarning(err: unknown, tempDir?: string): string {
  let msg = err instanceof Error ? err.message : String(err);
  if (tempDir) {
    msg = msg.split(tempDir).join("<tmp>");
  }
  const sysTmp = tmpdir().replace(/\/+$/, "");
  if (sysTmp) {
    msg = msg.split(`${sysTmp}/aula-`).join("<tmp>/aula-");
  }
  msg = msg
    .replace(/(?:\/[A-Za-z0-9._-]+)*\/aula-(?:pdf|img)-ocr-[^\s:'"]*/g, "<tmp>")
    .replace(/<tmp>\/aula-(?:pdf|img)-ocr-[^\s:'"]*/g, "<tmp>")
    .replace(/\s+/g, " ")
    .trim();
  return msg.length > 200 ? `${msg.slice(0, 197)}...` : msg || "ocr_failed";
}
