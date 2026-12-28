import { describe, expect, it } from "vitest";
import {
  buildExtractionCacheKey,
  DEFAULT_EXTRACTION_CACHE_MAX_ENTRIES,
  DEFAULT_EXTRACTION_CACHE_MAX_TEXT_BYTES,
  DocumentExtractionCache,
  LocalDocumentExtractor,
} from "../src/document-ocr.js";

describe("DocumentExtractionCache & LocalDocumentExtractor LRU bounds", () => {
  it("keys cache by sha256(buffer) + ocrEnabled and returns cacheHit on hits without re-running OCR", async () => {
    const buf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const keyOff = buildExtractionCacheKey(buf, false);
    const keyOn = buildExtractionCacheKey(buf, true);
    expect(keyOff).not.toBe(keyOn);
    expect(keyOff).toMatch(/^[0-9a-f]{64}:0$/);
    expect(keyOn).toMatch(/^[0-9a-f]{64}:1$/);

    let tesseractCalls = 0;
    const extractor = new LocalDocumentExtractor(true, 1);
    const inst = extractor as unknown as {
      probeOcr: () => Promise<{ available: boolean; languages: string[] }>;
      runTesseractFile: () => Promise<string>;
    };
    inst.probeOcr = async () => ({ available: true, languages: ["dan"] });
    inst.runTesseractFile = async () => {
      tesseractCalls += 1;
      return "Husk svømmetøj onsdag 2/12";
    };

    const first = await extractor.extractText(buf, "image/png", "seddel.png");
    expect(first.cacheHit).toBe(false);
    expect(first.ocrUsed).toBe(true);
    expect(tesseractCalls).toBe(1);

    // Mutating caller copy must not corrupt cached entry
    first.text = "MUTATED";

    const second = await extractor.extractText(
      Buffer.from(buf),
      "application/octet-stream",
      "copy",
    );
    expect(second.cacheHit).toBe(true);
    expect(second.ocrUsed).toBe(true);
    expect(second.text).toBe("Husk svømmetøj onsdag 2/12");
    expect(tesseractCalls).toBe(1);
  });

  it("enforces default max 64 entries with true LRU recency promotion", async () => {
    expect(DEFAULT_EXTRACTION_CACHE_MAX_ENTRIES).toBe(64);
    const extractor = new LocalDocumentExtractor(false, 1);

    for (let i = 0; i < 64; i += 1) {
      const res = await extractor.extractText(
        Buffer.from(`Dokument nr. ${i}`, "utf8"),
        "text/plain",
        `doc-${i}.txt`,
      );
      expect(res.cacheHit).toBe(false);
    }
    expect(extractor.getCacheStats().entries).toBe(64);

    // Touch entry 0 so entry 1 becomes the least-recently-used
    const hit0 = await extractor.extractText(
      Buffer.from("Dokument nr. 0", "utf8"),
      "text/plain",
      "doc-0.txt",
    );
    expect(hit0.cacheHit).toBe(true);

    // Insert 65th distinct document -> evicts entry 1, keeps entry 0
    const res64 = await extractor.extractText(
      Buffer.from("Dokument nr. 64", "utf8"),
      "text/plain",
      "doc-64.txt",
    );
    expect(res64.cacheHit).toBe(false);
    expect(extractor.getCacheStats().entries).toBe(64);

    const stillCached0 = await extractor.extractText(
      Buffer.from("Dokument nr. 0", "utf8"),
      "text/plain",
      "doc-0.txt",
    );
    expect(stillCached0.cacheHit).toBe(true);

    const evicted1 = await extractor.extractText(
      Buffer.from("Dokument nr. 1", "utf8"),
      "text/plain",
      "doc-1.txt",
    );
    expect(evicted1.cacheHit).toBe(false);
    expect(extractor.getCacheStats().entries).toBe(64);
  });

  it("enforces <= 2 MB total cached UTF-8 text cap and skips single > 2 MB items cleanly", async () => {
    expect(DEFAULT_EXTRACTION_CACHE_MAX_TEXT_BYTES).toBe(2 * 1024 * 1024);
    const extractor = new LocalDocumentExtractor(false, 1);
    const chunkSize = 600 * 1024; // 600 KB each; 3 fit (1.8 MB), 4th (2.4 MB) evicts oldest

    const bufs = [0, 1, 2, 3].map((i) =>
      Buffer.from(`${i}-${"a".repeat(chunkSize)}`, "utf8"),
    );
    for (const b of bufs) {
      const r = await extractor.extractText(b, "text/plain", "big.txt");
      expect(r.cacheHit).toBe(false);
    }

    const stats = extractor.getCacheStats();
    expect(stats.entries).toBe(3);
    expect(stats.textBytes).toBeLessThanOrEqual(2 * 1024 * 1024);

    // Entry 0 was evicted by byte cap; entries 1..3 remain cached
    expect(
      (await extractor.extractText(bufs[1]!, "text/plain", "big.txt")).cacheHit,
    ).toBe(true);
    expect(
      (await extractor.extractText(bufs[0]!, "text/plain", "big.txt")).cacheHit,
    ).toBe(false);
    expect(extractor.getCacheStats().textBytes).toBeLessThanOrEqual(
      2 * 1024 * 1024,
    );

    // Single > 2 MB text must not be stored and must not wipe existing entries
    const huge = Buffer.from("x".repeat(2 * 1024 * 1024 + 64), "utf8");
    const hugeRes = await extractor.extractText(huge, "text/plain", "huge.txt");
    expect(hugeRes.cacheHit).toBe(false);
    expect(extractor.getCacheStats().entries).toBe(3);
    expect(
      (await extractor.extractText(huge, "text/plain", "huge.txt")).cacheHit,
    ).toBe(false);
  });

  it("does not cache unsupported types or transient OCR subprocess failures", async () => {
    const cache = new DocumentExtractionCache();
    expect(
      cache.set("k1", {
        text: "",
        method: "unsupported",
        ocrUsed: false,
        pagesProcessed: 0,
        cacheHit: false,
        warning: "Unsupported mime/ext: application/zip",
      }),
    ).toBe(false);

    let attempts = 0;
    const extractor = new LocalDocumentExtractor(true, 1);
    const inst = extractor as unknown as {
      probeOcr: () => Promise<{ available: boolean; languages: string[] }>;
      runTesseractFile: () => Promise<string>;
    };
    inst.probeOcr = async () => ({ available: true, languages: ["dan"] });
    inst.runTesseractFile = async () => {
      attempts += 1;
      if (attempts === 1) throw new Error("transient tesseract timeout");
      return "Husk madpakke fredag 4/12";
    };

    const img = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const failed = await extractor.extractText(img, "image/png", "a.png");
    expect(failed.ocrUsed).toBe(false);
    expect(failed.cacheHit).toBe(false);
    expect(failed.warning).toContain("transient");

    const retried = await extractor.extractText(img, "image/png", "a.png");
    expect(retried.ocrUsed).toBe(true);
    expect(retried.cacheHit).toBe(false);
    expect(retried.text).toBe("Husk madpakke fredag 4/12");

    const hit = await extractor.extractText(img, "image/png", "a.png");
    expect(hit.cacheHit).toBe(true);
    expect(attempts).toBe(2);
  });

  it("isolates extraction cache keys by extraction mode (text/plain vs text/html)", async () => {
    const htmlBytes = Buffer.from(
      "<p>Husk gummist&oslash;vler fredag d. 4/12.</p>",
      "utf8",
    );
    expect(buildExtractionCacheKey(htmlBytes, true, "html")).not.toBe(
      buildExtractionCacheKey(htmlBytes, true, "plain_text"),
    );
    expect(buildExtractionCacheKey(htmlBytes, false)).toMatch(
      /^[0-9a-f]{64}:0$/,
    );

    const extractor = new LocalDocumentExtractor(false, 1);
    const plainRes = await extractor.extractText(
      htmlBytes,
      "text/plain",
      "doc.txt",
    );
    expect(plainRes.cacheHit).toBe(false);
    expect(plainRes.text).toContain("&oslash;");

    const htmlRes = await extractor.extractText(
      htmlBytes,
      "text/html",
      "doc.html",
    );
    expect(htmlRes.cacheHit).toBe(false);
    expect(htmlRes.text).toBe("Husk gummistøvler fredag d. 4/12.");

    const htmlHit = await extractor.extractText(
      htmlBytes,
      "text/html; charset=utf-8",
      "doc",
    );
    expect(htmlHit.cacheHit).toBe(true);
    expect(htmlHit.text).toBe("Husk gummistøvler fredag d. 4/12.");
  });

  it("expires cached entries after ttlMs and reclaims entries/textBytes", () => {
    let nowTs = 1000;
    const cache = new DocumentExtractionCache({
      ttlMs: 1000,
      now: () => nowTs,
    });
    expect(
      cache.set("k-ttl", {
        text: "Husk regntøj",
        method: "plain_text",
        ocrUsed: false,
        pagesProcessed: 1,
        cacheHit: false,
      }),
    ).toBe(true);
    expect(cache.getStats().entries).toBe(1);
    expect(cache.getStats().textBytes).toBeGreaterThan(0);

    nowTs = 1500;
    expect(cache.get("k-ttl")?.cacheHit).toBe(true);

    nowTs = 2000;
    expect(cache.get("k-ttl")).toBeUndefined();
    expect(cache.getStats().entries).toBe(0);
    expect(cache.getStats().textBytes).toBe(0);
  });
});
