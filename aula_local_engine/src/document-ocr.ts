import { execFile } from "node:child_process";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { promisify } from "node:util";
import {
  buildExtractionCacheKey,
  DocumentExtractionCache,
  type ExtractionCacheOptions,
  type ExtractionCacheStats,
} from "./document-cache.js";
import {
  DEFAULT_MAX_OCR_QUEUE,
  type DocumentTextResult,
  extractPdfTextLayer,
  IMAGE_EXTS,
  IMAGE_MIME_TO_EXT,
  normalizeMimeType,
  sanitizeOcrWarning,
  Semaphore,
  sniffDocumentType,
} from "./document-ocr-helpers.js";
import { htmlToStructuredText } from "./html-clean.js";
import { validateImageBounds } from "./image-bounds.js";

export {
  buildExtractionCacheKey,
  DEFAULT_EXTRACTION_CACHE_MAX_ENTRIES,
  DEFAULT_EXTRACTION_CACHE_MAX_TEXT_BYTES,
  DEFAULT_EXTRACTION_CACHE_TTL_MS,
  DocumentExtractionCache,
  type ExtractionCacheOptions,
  type ExtractionCacheStats,
  shouldCacheExtraction,
} from "./document-cache.js";
export {
  type DocumentTextResult,
  extractPdfTextLayer,
  MAX_PDF_TEXT_CHARS,
  normalizeMimeType,
  OcrQueueFullError,
  openPdfWithTimeout,
  sanitizeOcrWarning,
  Semaphore,
  sniffDocumentType,
} from "./document-ocr-helpers.js";
export {
  type ImageBoundsResult,
  type ImageBoundsWarning,
  MAX_IMAGE_DIMENSION,
  MAX_IMAGE_PIXELS,
  MAX_TIFF_IFD_ENTRIES,
  MAX_TIFF_PAGES,
  validateImageBounds,
} from "./image-bounds.js";

type ExtractionTarget =
  | { mode: "html" }
  | { mode: "plain_text" }
  | { mode: "pdf" }
  | { mode: "unsupported" }
  | { mode: "image"; imgExt: string };

const execFileAsync = promisify(execFile);

export class LocalDocumentExtractor {
  private readonly sem: Semaphore;
  private readonly cache: DocumentExtractionCache;
  private tesseractAvailable: boolean | null = null;
  private tesseractLangs: string[] = [];

  constructor(
    private readonly enableOcr: boolean,
    maxConcurrency = 1,
    maxQueue = DEFAULT_MAX_OCR_QUEUE,
    cacheOptions?: ExtractionCacheOptions,
  ) {
    this.sem = new Semaphore(
      Math.max(1, Math.min(4, maxConcurrency)),
      Math.max(0, maxQueue),
    );
    this.cache = new DocumentExtractionCache(cacheOptions);
  }

  getCacheStats(): ExtractionCacheStats {
    return this.cache.getStats();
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
    const target = this.resolveExtractionTarget(buffer, mimeType, filename);
    if (target.mode === "unsupported") {
      const ext = extname(filename || "").toLowerCase();
      return {
        text: "",
        method: "unsupported",
        ocrUsed: false,
        pagesProcessed: 0,
        cacheHit: false,
        warning: `Unsupported mime/ext: ${mimeType || ext}`,
      };
    }
    const cacheKey = buildExtractionCacheKey(
      buffer,
      this.enableOcr,
      target.mode,
    );
    const cached = this.cache.get(cacheKey);
    if (cached) return cached;

    const fresh = await this.extractByTarget(buffer, target);
    this.cache.set(cacheKey, fresh);
    return fresh;
  }

  private resolveExtractionTarget(
    buffer: Buffer,
    mimeType: string,
    filename: string,
  ): ExtractionTarget {
    const baseMime = normalizeMimeType(mimeType);
    const ext = extname(filename || "").toLowerCase();

    if (baseMime === "text/html" || ext === ".html" || ext === ".htm") {
      return { mode: "html" };
    }

    if (baseMime.startsWith("text/") || ext === ".txt") {
      return { mode: "plain_text" };
    }

    if (baseMime === "application/pdf" || ext === ".pdf") {
      return { mode: "pdf" };
    }

    if (baseMime.startsWith("image/") || IMAGE_EXTS.has(ext)) {
      const imgExt = IMAGE_EXTS.has(ext)
        ? ext
        : (IMAGE_MIME_TO_EXT[baseMime] ?? ".png");
      return { mode: "image", imgExt };
    }

    if (baseMime === "" || baseMime === "application/octet-stream") {
      const sniffed = sniffDocumentType(buffer);
      if (sniffed?.kind === "pdf") {
        return { mode: "pdf" };
      }
      if (sniffed?.kind === "image") {
        return { mode: "image", imgExt: sniffed.ext };
      }
    }

    return { mode: "unsupported" };
  }

  private async extractByTarget(
    buffer: Buffer,
    target: Exclude<ExtractionTarget, { mode: "unsupported" }>,
  ): Promise<DocumentTextResult> {
    if (target.mode === "html") {
      return { text: htmlToStructuredText(buffer.toString("utf8")), method: "plain_text", ocrUsed: false, pagesProcessed: 1, cacheHit: false };
    }
    if (target.mode === "plain_text") {
      return { text: buffer.toString("utf8").trim(), method: "plain_text", ocrUsed: false, pagesProcessed: 1, cacheHit: false };
    }
    return target.mode === "pdf" ? this.extractFromPdf(buffer) : this.extractFromImage(buffer, target.imgExt);
  }

  private async extractFromPdf(buffer: Buffer): Promise<DocumentTextResult> {
    return this.sem.run(async () => {
      const { text, pages } = await extractPdfTextLayer(buffer);

      if (text.replace(/\s+/g, "").length >= 40) {
        return {
          text,
          method: "pdf_text",
          ocrUsed: false,
          pagesProcessed: Math.max(1, pages),
          cacheHit: false,
        };
      }

      if (!this.enableOcr) {
        return {
          text,
          method: "pdf_text",
          ocrUsed: false,
          pagesProcessed: pages,
          cacheHit: false,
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
          cacheHit: false,
          warning: "tesseract_not_installed",
        };
      }

      const dir = await mkdtemp(join(tmpdir(), "aula-pdf-ocr-"));
      try {
        const pdfPath = join(dir, "input.pdf");
        await writeFile(pdfPath, buffer);
        const pngs = await this.rasterizePdfToPngs(pdfPath, dir);
        const lang = this.pickTesseractLang();
        const pageTexts: string[] = [];
        for (const png of pngs) {
          const out = await this.runTesseractFile(join(dir, png), lang);
          if (out) pageTexts.push(out);
        }
        const ocrText = pageTexts.join("\n\n").trim();
        if (!ocrText && text) {
          return {
            text,
            method: "pdf_text",
            ocrUsed: false,
            pagesProcessed: Math.max(1, pages),
            cacheHit: false,
          };
        }
        return {
          text: ocrText,
          method: "pdf_ocr",
          ocrUsed: true,
          pagesProcessed: pngs.length,
          cacheHit: false,
        };
      } catch (err) {
        return {
          text,
          method: "pdf_ocr",
          ocrUsed: false,
          pagesProcessed: pages,
          cacheHit: false,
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
        cacheHit: false,
        warning: "ocr_disabled",
      };
    }
    const bounds = validateImageBounds(buffer);
    if (!bounds.ok) {
      return {
        text: "",
        method: "image_ocr",
        ocrUsed: false,
        pagesProcessed: 0,
        cacheHit: false,
        warning: bounds.warning,
      };
    }
    const probe = await this.probeOcr();
    if (!probe.available) {
      return {
        text: "",
        method: "image_ocr",
        ocrUsed: false,
        pagesProcessed: 0,
        cacheHit: false,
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
          cacheHit: false,
        };
      } catch (err) {
        return {
          text: "",
          method: "image_ocr",
          ocrUsed: false,
          pagesProcessed: 0,
          cacheHit: false,
          warning: sanitizeOcrWarning(err, dir),
        };
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
  }

  private async rasterizePdfToPngs(
    pdfPath: string,
    dir: string,
  ): Promise<string[]> {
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
    return (await readdir(dir)).filter((f) => f.endsWith(".png")).sort();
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
