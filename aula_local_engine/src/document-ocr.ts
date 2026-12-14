import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const MAX_PDF_TEXT_PAGES = 8;
const PDF_TEXT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_OCR_QUEUE = 8;

export class OcrQueueFullError extends Error {
  readonly statusCode = 503;

  constructor(message = "OCR queue full, try again later") {
    super(message);
    this.name = "OcrQueueFullError";
  }
}

interface PdfPageLike {
  getTextContent: () => Promise<{
    items: Array<{ str?: string; hasEOL?: boolean }>;
  }>;
  cleanup?: () => void;
}

interface PdfProxyLike {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfPageLike>;
  destroy: () => Promise<void>;
}

export interface DocumentTextResult {
  text: string;
  method: "pdf_text" | "pdf_ocr" | "image_ocr" | "plain_text" | "unsupported";
  ocrUsed: boolean;
  pagesProcessed: number;
  warning?: string;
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

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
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

export class LocalDocumentExtractor {
  private readonly sem: Semaphore;
  private tesseractAvailable: boolean | null = null;
  private tesseractLangs: string[] = [];

  constructor(
    private readonly enableOcr: boolean,
    maxConcurrency = 1,
    maxQueue = DEFAULT_MAX_OCR_QUEUE,
  ) {
    this.sem = new Semaphore(
      Math.max(1, Math.min(4, maxConcurrency)),
      Math.max(0, maxQueue),
    );
  }

  async probeOcr(): Promise<{ available: boolean; languages: string[] }> {
    if (this.tesseractAvailable !== null) {
      return {
        available: this.tesseractAvailable,
        languages: this.tesseractLangs,
      };
    }
    try {
      const { stdout } = await execFileAsync("tesseract", ["--list-langs"], {
        timeout: 5000,
      });
      const langs = stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.toLowerCase().startsWith("list of"));
      this.tesseractAvailable = true;
      this.tesseractLangs = langs;
    } catch {
      this.tesseractAvailable = false;
      this.tesseractLangs = [];
    }
    return {
      available: this.tesseractAvailable,
      languages: this.tesseractLangs,
    };
  }

  async extractText(
    buffer: Buffer,
    mimeType: string,
    filename: string,
  ): Promise<DocumentTextResult> {
    const lowerMime = (mimeType || "").toLowerCase();
    const ext = extname(filename || "").toLowerCase();

    if (lowerMime.startsWith("text/") || ext === ".txt") {
      return {
        text: buffer.toString("utf8").trim(),
        method: "plain_text",
        ocrUsed: false,
        pagesProcessed: 1,
      };
    }

    if (lowerMime === "application/pdf" || ext === ".pdf") {
      return this.extractFromPdf(buffer);
    }

    if (
      lowerMime.startsWith("image/") ||
      [".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"].includes(ext)
    ) {
      return this.extractFromImage(buffer, ext || ".png");
    }

    return {
      text: "",
      method: "unsupported",
      ocrUsed: false,
      pagesProcessed: 0,
      warning: `Unsupported mime/ext: ${mimeType || ext}`,
    };
  }

  private async extractFromPdf(buffer: Buffer): Promise<DocumentTextResult> {
    return this.sem.run(async () => {
      let text = "";
      let pages = 0;
      let pdf: PdfProxyLike | null = null;
      try {
        const deadline = Date.now() + PDF_TEXT_TIMEOUT_MS;
        const { getDocumentProxy } = await import("unpdf");
        const loadedPdf = (await withTimeout(
          getDocumentProxy(new Uint8Array(buffer)),
          deadline - Date.now(),
          "pdf_open",
        )) as unknown as PdfProxyLike;
        pdf = loadedPdf;
        const maxPages = Math.min(loadedPdf.numPages, MAX_PDF_TEXT_PAGES);
        const pageTexts: string[] = [];
        for (let pageNum = 1; pageNum <= maxPages; pageNum += 1) {
          const page = await withTimeout(
            loadedPdf.getPage(pageNum),
            deadline - Date.now(),
            "pdf_page",
          );
          try {
            const content = await withTimeout(
              page.getTextContent(),
              deadline - Date.now(),
              "pdf_text",
            );
            const pageStr = content.items
              .filter((item) => item.str != null)
              .map((item) => `${item.str ?? ""}${item.hasEOL ? "\n" : ""}`)
              .join("")
              .trim();
            if (pageStr) pageTexts.push(pageStr);
            pages += 1;
          } finally {
            page.cleanup?.();
          }
        }
        text = pageTexts.join("\n\n").trim();
      } catch {
        text = "";
      } finally {
        if (pdf) {
          await pdf.destroy().catch(() => {});
        }
      }

      // If PDF already has a usable text layer, skip OCR completely (<20ms)
      if (text.replace(/\s+/g, "").length >= 40) {
        return {
          text,
          method: "pdf_text",
          ocrUsed: false,
          pagesProcessed: Math.max(1, pages),
        };
      }

      if (!this.enableOcr) {
        return {
          text,
          method: "pdf_text",
          ocrUsed: false,
          pagesProcessed: pages,
          warning: text ? undefined : "pdf_has_no_text_layer_and_ocr_disabled",
        };
      }

      const probe = await this.probeOcr();
      if (!probe.available) {
        return {
          text,
          method: "pdf_text",
          ocrUsed: false,
          pagesProcessed: pages,
          warning: "tesseract_not_installed",
        };
      }

      const dir = await mkdtemp(join(tmpdir(), "aula-pdf-ocr-"));
      try {
        const pdfPath = join(dir, "input.pdf");
        await writeFile(pdfPath, buffer);
        // Rasterize first 4 pages max (capped at 2400px) to protect Raspberry Pi RAM/CPU
        await execFileAsync(
          "pdftoppm",
          [
            "-png",
            "-r",
            "200",
            "-scale-to",
            "2400",
            "-f",
            "1",
            "-l",
            "4",
            pdfPath,
            join(dir, "p"),
          ],
          { timeout: 25_000 },
        );
        const pngs = (await readdir(dir))
          .filter((f) => f.endsWith(".png"))
          .sort();
        const lang = this.pickTesseractLang();
        const pageTexts: string[] = [];
        for (const png of pngs) {
          const out = await this.runTesseractFile(join(dir, png), lang);
          if (out) pageTexts.push(out);
        }
        return {
          text: pageTexts.join("\n\n").trim(),
          method: "pdf_ocr",
          ocrUsed: true,
          pagesProcessed: pngs.length,
        };
      } catch (err) {
        return {
          text,
          method: "pdf_ocr",
          ocrUsed: false,
          pagesProcessed: pages,
          warning: sanitizeOcrWarning(err, dir),
        };
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
  }

  private async extractFromImage(
    buffer: Buffer,
    ext: string,
  ): Promise<DocumentTextResult> {
    if (!this.enableOcr) {
      return {
        text: "",
        method: "image_ocr",
        ocrUsed: false,
        pagesProcessed: 0,
        warning: "ocr_disabled",
      };
    }
    const probe = await this.probeOcr();
    if (!probe.available) {
      return {
        text: "",
        method: "image_ocr",
        ocrUsed: false,
        pagesProcessed: 0,
        warning: "tesseract_not_installed",
      };
    }

    return this.sem.run(async () => {
      const dir = await mkdtemp(join(tmpdir(), "aula-img-ocr-"));
      try {
        const safeExt = /^\.[a-z0-9]{2,5}$/i.test(ext) ? ext : ".png";
        const imgPath = join(dir, `input${safeExt}`);
        await writeFile(imgPath, buffer);
        const lang = this.pickTesseractLang();
        const ocrText = await this.runTesseractFile(imgPath, lang);
        return {
          text: ocrText,
          method: "image_ocr",
          ocrUsed: true,
          pagesProcessed: 1,
        };
      } catch (err) {
        return {
          text: "",
          method: "image_ocr",
          ocrUsed: false,
          pagesProcessed: 0,
          warning: sanitizeOcrWarning(err, dir),
        };
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
  }

  private pickTesseractLang(): string {
    if (this.tesseractLangs.includes("dan")) return "dan";
    if (this.tesseractLangs.includes("eng")) return "eng";
    return this.tesseractLangs[0] ?? "dan";
  }

  private async runTesseractFile(
    filePath: string,
    lang: string,
  ): Promise<string> {
    const { stdout } = await execFileAsync(
      "tesseract",
      [filePath, "stdout", "-l", lang, "--psm", "6"],
      {
        timeout: 25_000,
        maxBuffer: 4 * 1024 * 1024,
        env: { ...process.env, OMP_THREAD_LIMIT: "1" },
      },
    );
    return stdout.trim();
  }
}
