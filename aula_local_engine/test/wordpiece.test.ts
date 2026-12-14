import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { WordPieceTokenizer } from "../src/wordpiece.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const VOCAB_PATH = join(HERE, "..", "models", "vocab.txt");
const PARITY_VECTORS_PATH = process.env.SKOLE_GATE_PARITY_VECTORS ?? "";
const HAS_PARITY_VECTORS = Boolean(
  PARITY_VECTORS_PATH && existsSync(PARITY_VECTORS_PATH),
);

describe("WordPieceTokenizer parity", () => {
  it("tokenizes Danish strings with Æ/Ø/Å, punctuation, MobilePay and emojis cleanly", () => {
    const tok = WordPieceTokenizer.fromVocabText(
      readFileSync(VOCAB_PATH, "utf8"),
    );
    const ids = tok.tokenizeIds("Æbletræer i Østergade på Åboulevarden.");
    expect(ids).toEqual([
      2, 135, 26995, 29219, 77, 10619, 7108, 1955, 6211, 21070, 4122, 16251,
      18, 3,
    ]);
    const mpEmojiIds = tok.tokenizeIds("MobilePay 1234AB 🎄!");
    expect(mpEmojiIds[0]).toBe(tok.clsId);
    expect(mpEmojiIds[mpEmojiIds.length - 1]).toBe(tok.sepId);
    expect(mpEmojiIds).toContain(tok.unkId); // emoji falls back to [UNK] cleanly
    expect(mpEmojiIds.length).toBeGreaterThan(5);
  });

  it("handles subwords, batch padding, truncation, control chars, and overlong words in CI", () => {
    const miniVocab = [
      "[PAD]",
      "[UNK]",
      "[CLS]",
      "[SEP]",
      "Husk",
      "mad",
      "##pakke",
      "svømme",
      "##tøj",
      "!",
      "50",
      "kr",
    ].join("\n");
    const tok = WordPieceTokenizer.fromVocabText(miniVocab);

    expect(tok.tokenizeIds("Husk\u0000 madpakke!")).toEqual([2, 4, 5, 6, 9, 3]);
    expect(tok.tokenizeIds("a".repeat(105))).toEqual([2, 1, 3]);
    expect(tok.tokenizeIds("Husk madpakke svømmetøj 50 kr !", 5)).toEqual([
      2, 4, 5, 6, 3,
    ]);

    const batch = tok.encodeBatch(["Husk 50 kr", "Husk madpakke!"], 16);
    expect(batch.batchSize).toBe(2);
    expect(batch.seqLength).toBe(6);
    expect(Array.from(batch.inputIds)).toEqual([
      2n, 4n, 10n, 11n, 3n, 0n,
      2n, 4n, 5n, 6n, 9n, 3n,
    ]);
    expect(Array.from(batch.attentionMask)).toEqual([
      1n, 1n, 1n, 1n, 1n, 0n,
      1n, 1n, 1n, 1n, 1n, 1n,
    ]);
    expect(Array.from(batch.tokenTypeIds)).toEqual(new Array(12).fill(0n));

    const empty = tok.encodeBatch([]);
    expect(empty.batchSize).toBe(0);
    expect(empty.seqLength).toBe(0);
    expect(empty.inputIds.length).toBe(0);
  });

  it.skipIf(!HAS_PARITY_VECTORS)(
    "matches every external parity vector token-for-token when SKOLE_GATE_PARITY_VECTORS is set",
    () => {
      const tok = WordPieceTokenizer.fromVocabText(
        readFileSync(VOCAB_PATH, "utf8"),
      );
      const vectors = JSON.parse(
        readFileSync(PARITY_VECTORS_PATH, "utf8"),
      ) as Array<{
        text: string;
        inputIds: number[];
        attentionMask: number[];
      }>;
      expect(vectors.length).toBeGreaterThan(0);
      for (const vec of vectors) {
        const ids = tok.tokenizeIds(vec.text, 96);
        expect(ids, `Mismatch for: ${vec.text}`).toEqual(vec.inputIds);
      }
    },
  );
});
