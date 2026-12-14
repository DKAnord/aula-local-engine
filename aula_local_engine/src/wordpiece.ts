/**
 * Pure-TypeScript HuggingFace-compatible cased WordPiece tokenizer (`do_lower_case = false`)
 * for `Maltehb/aelaectra-danish-electra-small-cased`.
 */

export interface EncodedBatch {
  inputIds: BigInt64Array;
  attentionMask: BigInt64Array;
  tokenTypeIds: BigInt64Array;
  batchSize: number;
  seqLength: number;
}

const UNICODE_SPACE_SEP = /^\p{Zs}$/u;
const UNICODE_CONTROL_LIKE = /^(?:\p{Cc}|\p{Cf}|\p{Co}|\p{Cs}|\p{Cn})$/u;
const UNICODE_PUNCT = /^(?:\p{Pd}|\p{Ps}|\p{Pe}|\p{Pc}|\p{Po}|\p{Pi}|\p{Pf})$/u;

function isWhitespace(cp: number, ch: string): boolean {
  if (cp === 0x20 || cp === 0x09 || cp === 0x0a || cp === 0x0d) return true;
  return UNICODE_SPACE_SEP.test(ch);
}

function isControl(cp: number, ch: string): boolean {
  if (cp === 0x09 || cp === 0x0a || cp === 0x0d) return false;
  return UNICODE_CONTROL_LIKE.test(ch);
}

function isChineseChar(cp: number): boolean {
  return (
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0x20000 && cp <= 0x2a6df) ||
    (cp >= 0x2a700 && cp <= 0x2b73f) ||
    (cp >= 0x2b740 && cp <= 0x2b81f) ||
    (cp >= 0x2b820 && cp <= 0x2ceaf) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0x2f800 && cp <= 0x2fa1f)
  );
}

function isPunctuation(cp: number, ch: string): boolean {
  if (
    (cp >= 33 && cp <= 47) ||
    (cp >= 58 && cp <= 64) ||
    (cp >= 91 && cp <= 96) ||
    (cp >= 123 && cp <= 126)
  ) {
    return true;
  }
  return UNICODE_PUNCT.test(ch);
}

export class WordPieceTokenizer {
  readonly padId: number;
  readonly unkId: number;
  readonly clsId: number;
  readonly sepId: number;

  constructor(
    private readonly vocab: Map<string, number>,
    private readonly maxInputCharsPerWord = 100,
  ) {
    this.padId = vocab.get("[PAD]") ?? 0;
    this.unkId = vocab.get("[UNK]") ?? 1;
    this.clsId = vocab.get("[CLS]") ?? 2;
    this.sepId = vocab.get("[SEP]") ?? 3;
  }

  static fromVocabText(vocabText: string): WordPieceTokenizer {
    const map = new Map<string, number>();
    const lines = vocabText.split("\n");
    for (let idx = 0; idx < lines.length; idx += 1) {
      const token = (lines[idx] ?? "").replace(/\r$/, "");
      if (token.length > 0 || idx === 0) {
        map.set(token, idx);
      }
    }
    return new WordPieceTokenizer(map);
  }

  tokenizeIds(text: string, maxLength = 96): number[] {
    const cleaned = this.cleanAndPadCjk(text);
    const preTokens = this.splitOnWhitespaceAndPunct(cleaned);
    const wpIds: number[] = [];
    const limit = Math.max(0, maxLength - 2);
    for (const word of preTokens) {
      if (wpIds.length >= limit) break;
      this.appendWordPieceIds(word, wpIds, limit);
    }
    return [this.clsId, ...wpIds, this.sepId];
  }

  encodeBatch(texts: string[], maxLength = 96): EncodedBatch {
    const batchSize = texts.length;
    if (batchSize === 0) {
      return {
        inputIds: new BigInt64Array(0),
        attentionMask: new BigInt64Array(0),
        tokenTypeIds: new BigInt64Array(0),
        batchSize: 0,
        seqLength: 0,
      };
    }
    const seqs = texts.map((t) => this.tokenizeIds(t, maxLength));
    const seqLength = Math.max(1, ...seqs.map((s) => s.length));
    const inputIds = new BigInt64Array(batchSize * seqLength);
    inputIds.fill(BigInt(this.padId));
    const attentionMask = new BigInt64Array(batchSize * seqLength);
    const tokenTypeIds = new BigInt64Array(batchSize * seqLength);

    for (let row = 0; row < seqs.length; row += 1) {
      const ids = seqs[row] ?? [];
      const base = row * seqLength;
      for (let col = 0; col < ids.length; col += 1) {
        inputIds[base + col] = BigInt(ids[col] ?? this.padId);
        attentionMask[base + col] = 1n;
      }
    }
    return { inputIds, attentionMask, tokenTypeIds, batchSize, seqLength };
  }

  private cleanAndPadCjk(text: string): string {
    let out = "";
    for (const ch of text) {
      const cp = ch.codePointAt(0) ?? 0;
      if (cp === 0 || cp === 0xfffd || isControl(cp, ch)) continue;
      if (isWhitespace(cp, ch)) {
        out += " ";
      } else if (isChineseChar(cp)) {
        out += ` ${ch} `;
      } else {
        out += ch;
      }
    }
    return out;
  }

  private splitOnWhitespaceAndPunct(cleaned: string): string[] {
    const out: string[] = [];
    let cur = "";
    for (const ch of cleaned) {
      const cp = ch.codePointAt(0) ?? 0;
      if (cp === 0x20) {
        if (cur.length > 0) {
          out.push(cur);
          cur = "";
        }
      } else if (isPunctuation(cp, ch)) {
        if (cur.length > 0) {
          out.push(cur);
          cur = "";
        }
        out.push(ch);
      } else {
        cur += ch;
      }
    }
    if (cur.length > 0) out.push(cur);
    return out;
  }

  private appendWordPieceIds(
    word: string,
    dest: number[],
    limit: number,
  ): void {
    const chars = Array.from(word);
    if (chars.length > this.maxInputCharsPerWord) {
      if (dest.length < limit) dest.push(this.unkId);
      return;
    }
    let start = 0;
    const subIds: number[] = [];
    let isBad = false;
    while (start < chars.length) {
      let end = chars.length;
      let matchedId: number | undefined;
      while (start < end) {
        const piece = chars.slice(start, end).join("");
        const sub = start === 0 ? piece : `##${piece}`;
        const id = this.vocab.get(sub);
        if (id !== undefined) {
          matchedId = id;
          break;
        }
        end -= 1;
      }
      if (matchedId === undefined) {
        isBad = true;
        break;
      }
      subIds.push(matchedId);
      start = end;
    }
    if (isBad) {
      if (dest.length < limit) dest.push(this.unkId);
    } else {
      for (const id of subIds) {
        if (dest.length >= limit) break;
        dest.push(id);
      }
    }
  }
}
