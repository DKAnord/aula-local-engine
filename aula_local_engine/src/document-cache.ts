import { createHash } from "node:crypto";
import type { DocumentTextResult } from "./document-ocr-helpers.js";

export const DEFAULT_EXTRACTION_CACHE_MAX_ENTRIES = 64;
export const DEFAULT_EXTRACTION_CACHE_MAX_TEXT_BYTES = 2 * 1024 * 1024; // 2 MB
export const DEFAULT_EXTRACTION_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

export interface ExtractionCacheOptions {
  maxEntries?: number;
  maxTextBytes?: number;
  ttlMs?: number;
  now?: () => number;
}

export interface ExtractionCacheStats {
  entries: number;
  maxEntries: number;
  textBytes: number;
  maxTextBytes: number;
}

interface CacheEntry {
  value: Omit<DocumentTextResult, "cacheHit">;
  bytes: number;
  expiresAt: number;
}

export function buildExtractionCacheKey(
  buffer: Buffer,
  ocrEnabled: boolean,
  mode?: string,
): string {
  const digest = createHash("sha256").update(buffer).digest("hex");
  return mode
    ? `${digest}:${ocrEnabled ? "1" : "0"}:${mode}`
    : `${digest}:${ocrEnabled ? "1" : "0"}`;
}

export function shouldCacheExtraction(result: DocumentTextResult): boolean {
  if (result.method === "unsupported") return false;
  if (
    !result.ocrUsed &&
    (result.method === "pdf_ocr" || result.method === "image_ocr") &&
    result.warning !== undefined &&
    result.warning !== "ocr_disabled" &&
    result.warning !== "tesseract_not_installed"
  ) {
    return false;
  }
  return true;
}

export class DocumentExtractionCache {
  readonly maxEntries: number;
  readonly maxTextBytes: number;
  readonly ttlMs: number;
  private readonly now: () => number;
  private readonly map = new Map<string, CacheEntry>();
  private totalBytes = 0;

  constructor(options: ExtractionCacheOptions = {}) {
    this.maxEntries = Math.max(
      0,
      Math.floor(options.maxEntries ?? DEFAULT_EXTRACTION_CACHE_MAX_ENTRIES),
    );
    this.maxTextBytes = Math.max(
      0,
      Math.floor(
        options.maxTextBytes ?? DEFAULT_EXTRACTION_CACHE_MAX_TEXT_BYTES,
      ),
    );
    this.ttlMs = Math.floor(options.ttlMs ?? DEFAULT_EXTRACTION_CACHE_TTL_MS);
    this.now = options.now ?? Date.now;
  }

  private pruneExpired(nowTs: number): void {
    if (this.ttlMs <= 0) return;
    for (const [key, entry] of this.map) {
      if (nowTs >= entry.expiresAt) {
        this.totalBytes -= entry.bytes;
        this.map.delete(key);
      }
    }
  }

  get size(): number {
    return this.map.size;
  }

  get textBytes(): number {
    return this.totalBytes;
  }

  getStats(): ExtractionCacheStats {
    this.pruneExpired(this.now());
    return {
      entries: this.map.size,
      maxEntries: this.maxEntries,
      textBytes: this.totalBytes,
      maxTextBytes: this.maxTextBytes,
    };
  }

  get(key: string): DocumentTextResult | undefined {
    const existing = this.map.get(key);
    if (!existing) return undefined;
    if (this.ttlMs > 0 && this.now() >= existing.expiresAt) {
      this.totalBytes -= existing.bytes;
      this.map.delete(key);
      return undefined;
    }
    // Refresh LRU order in insertion-ordered Map
    this.map.delete(key);
    this.map.set(key, existing);
    return {
      ...existing.value,
      cacheHit: true,
    };
  }

  set(key: string, result: DocumentTextResult): boolean {
    if (!shouldCacheExtraction(result)) return false;
    if (this.maxEntries <= 0 || this.maxTextBytes <= 0) return false;
    const nowTs = this.now();
    this.pruneExpired(nowTs);

    const bytes = Buffer.byteLength(result.text, "utf8");
    if (bytes > this.maxTextBytes) {
      // Single item exceeds total byte cap: remove any stale entry for `key`,
      // without evicting unrelated cached documents.
      const prev = this.map.get(key);
      if (prev) {
        this.totalBytes -= prev.bytes;
        this.map.delete(key);
      }
      return false;
    }

    const prev = this.map.get(key);
    if (prev) {
      this.totalBytes -= prev.bytes;
      this.map.delete(key);
    }

    while (
      this.map.size > 0 &&
      (this.map.size >= this.maxEntries ||
        this.totalBytes + bytes > this.maxTextBytes)
    ) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.map.get(oldestKey);
      if (oldest) {
        this.totalBytes -= oldest.bytes;
      }
      this.map.delete(oldestKey);
    }

    const stored: Omit<DocumentTextResult, "cacheHit"> = {
      text: result.text,
      method: result.method,
      ocrUsed: result.ocrUsed,
      pagesProcessed: result.pagesProcessed,
      ...(result.warning !== undefined ? { warning: result.warning } : {}),
    };
    const expiresAt =
      this.ttlMs > 0 ? nowTs + this.ttlMs : Number.POSITIVE_INFINITY;
    this.map.set(key, { value: stored, bytes, expiresAt });
    this.totalBytes += bytes;
    return true;
  }

  clear(): void {
    this.map.clear();
    this.totalBytes = 0;
  }
}
