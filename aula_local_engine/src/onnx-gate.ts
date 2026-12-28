import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { OnnxGateLabel, OnnxGateProbs, OnnxGateScore } from "skole-parser";
import type { OnnxGateErrorCode } from "./types.js";
import { WordPieceTokenizer } from "./wordpiece.js";

interface ModelMeta {
  modelId: string;
  version: number;
  modelFile: string;
  sha256: string;
  maxLength: number;
  labels: OnnxGateLabel[];
  noiseThreshold: number;
  rescueThreshold: number;
}

const DEFAULT_META: ModelMeta = {
  modelId: "skole-gate-da-v7",
  version: 7,
  modelFile: "skole-gate-da-fp16.onnx",
  sha256: "",
  maxLength: 96,
  labels: ["stoej", "pakke", "opgave", "aendring"],
  noiseThreshold: 0.8,
  rescueThreshold: 0.99,
};

const MAX_BATCH = 32;

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export class OnnxGateRunner {
  private meta: ModelMeta | null = null;
  private metaCorrupt = false;
  private tokenizer: WordPieceTokenizer | null = null;
  private session: unknown = null;
  private ort: typeof import("onnxruntime-node") | null = null;
  private lastError: OnnxGateErrorCode | null = null;
  private initPromise: Promise<boolean> | null = null;

  constructor(
    private readonly modelsDir: string,
    private readonly enabled: boolean,
    private readonly modelFilePath?: string,
  ) {}

  private resolveModelPath(meta: ModelMeta): string {
    const override = (
      this.modelFilePath !== undefined
        ? this.modelFilePath
        : (process.env.MODEL_FILE_PATH ?? "")
    ).trim();
    return override || join(this.modelsDir, meta.modelFile);
  }

  private loadMeta(): ModelMeta {
    if (this.meta) return this.meta;
    const metaPath = join(this.modelsDir, "model_meta.json");
    if (!existsSync(metaPath)) {
      this.metaCorrupt = true;
      this.meta = DEFAULT_META;
      return this.meta;
    }
    try {
      const raw = JSON.parse(readFileSync(metaPath, "utf8")) as Partial<ModelMeta>;
      if (typeof raw.sha256 !== "string" || !raw.sha256.trim()) {
        this.metaCorrupt = true;
      }
      this.meta = {
        ...DEFAULT_META,
        ...raw,
        labels:
          Array.isArray(raw.labels) && raw.labels.length === 4
            ? (raw.labels as OnnxGateLabel[])
            : DEFAULT_META.labels,
      };
    } catch {
      this.metaCorrupt = true;
      this.meta = DEFAULT_META;
    }
    return this.meta;
  }

  getThresholds(): { noiseThreshold: number; rescueThreshold: number } {
    const m = this.loadMeta();
    return {
      noiseThreshold: m.noiseThreshold,
      rescueThreshold: m.rescueThreshold,
    };
  }

  isAssetPresent(): boolean {
    const meta = this.loadMeta();
    return (
      existsSync(this.resolveModelPath(meta)) &&
      existsSync(join(this.modelsDir, "vocab.txt"))
    );
  }

  private async isAssetPresentAsync(): Promise<boolean> {
    const meta = this.loadMeta();
    const [hasModel, hasVocab] = await Promise.all([
      fileExists(this.resolveModelPath(meta)),
      fileExists(join(this.modelsDir, "vocab.txt")),
    ]);
    return hasModel && hasVocab;
  }

  getStatus(): {
    enabled: boolean;
    available: boolean;
    ready: boolean;
    modelId: string | null;
    error: OnnxGateErrorCode | null;
  } {
    const meta = this.loadMeta();
    const available = this.isAssetPresent();
    return {
      enabled: this.enabled,
      available,
      ready: this.session !== null,
      modelId: available ? meta.modelId : null,
      error: this.lastError,
    };
  }

  async getStatusAsync(): Promise<{
    enabled: boolean;
    available: boolean;
    ready: boolean;
    modelId: string | null;
    error: OnnxGateErrorCode | null;
  }> {
    const meta = this.loadMeta();
    const available = await this.isAssetPresentAsync();
    return {
      enabled: this.enabled,
      available,
      ready: this.session !== null,
      modelId: available ? meta.modelId : null,
      error: this.lastError,
    };
  }

  async ensureReady(): Promise<boolean> {
    if (!this.enabled) return false;
    if (this.session !== null) return true;
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.initInternal();
    const ok = await this.initPromise;
    if (!ok) this.initPromise = null;
    return ok;
  }

  private async initInternal(): Promise<boolean> {
    try {
      const meta = this.loadMeta();
      if (this.metaCorrupt) {
        this.lastError = "init_failed";
        return false;
      }
      const modelPath = this.resolveModelPath(meta);
      const vocabPath = join(this.modelsDir, "vocab.txt");
      const [hasModel, hasVocab] = await Promise.all([
        fileExists(modelPath),
        fileExists(vocabPath),
      ]);
      if (!hasModel || !hasVocab) {
        this.lastError = "model_missing";
        return false;
      }
      const modelBytes = await readFile(modelPath);
      const digest = createHash("sha256").update(modelBytes).digest("hex");
      if (digest !== meta.sha256.toLowerCase()) {
        this.lastError = "model_sha256_mismatch";
        return false;
      }
      const vocabText = await readFile(vocabPath, "utf8");
      this.tokenizer = WordPieceTokenizer.fromVocabText(vocabText);
      const ort = await import("onnxruntime-node");
      this.ort = ort;
      this.session = await ort.InferenceSession.create(modelPath, {
        executionProviders: ["cpu"],
        intraOpNumThreads: 2,
        graphOptimizationLevel: "all",
      });
      this.lastError = null;
      return true;
    } catch {
      this.lastError = "init_failed";
      return false;
    }
  }

  async classifyBatch(texts: string[]): Promise<Array<OnnxGateScore | null>> {
    if (texts.length === 0) return [];
    const ready = await this.ensureReady();
    if (!ready || !this.session || !this.tokenizer || !this.ort) {
      return texts.map(() => null);
    }
    const meta = this.loadMeta();
    const out: Array<OnnxGateScore | null> = [];
    const ort = this.ort;
    const session = this.session as import("onnxruntime-node").InferenceSession;

    for (let offset = 0; offset < texts.length; offset += MAX_BATCH) {
      const slice = texts.slice(offset, offset + MAX_BATCH);
      try {
        const encoded = this.tokenizer.encodeBatch(slice, meta.maxLength);
        const dims = [encoded.batchSize, encoded.seqLength];
        const feeds: Record<string, import("onnxruntime-node").Tensor> = {
          input_ids: new ort.Tensor("int64", encoded.inputIds, dims),
          attention_mask: new ort.Tensor("int64", encoded.attentionMask, dims),
          token_type_ids: new ort.Tensor("int64", encoded.tokenTypeIds, dims),
        };
        const results = await session.run(feeds);
        const firstKey = Object.keys(results)[0];
        const logitsTensor = firstKey ? results[firstKey] : undefined;
        const data = logitsTensor?.data as Float32Array | undefined;
        if (!data) {
          for (let i = 0; i < slice.length; i += 1) out.push(null);
          continue;
        }
        const numLabels = meta.labels.length;
        for (let row = 0; row < slice.length; row += 1) {
          const base = row * numLabels;
          const rowLogits = [
            data[base] ?? 0,
            data[base + 1] ?? 0,
            data[base + 2] ?? 0,
            data[base + 3] ?? 0,
          ];
          out.push(logitsToScore(rowLogits, meta.labels));
        }
      } catch {
        this.lastError = "inference_failed";
        for (let i = 0; i < slice.length; i += 1) out.push(null);
      }
    }
    return out;
  }
}

function logitsToScore(
  logits: number[],
  labels: OnnxGateLabel[],
): OnnxGateScore {
  const maxVal = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - maxVal));
  const sum = Math.max(
    1e-12,
    exps.reduce((a, b) => a + b, 0),
  );
  const probsArr = exps.map((e) => e / sum);
  let bestIdx = 0;
  for (let i = 1; i < probsArr.length; i += 1) {
    if ((probsArr[i] ?? 0) > (probsArr[bestIdx] ?? 0)) bestIdx = i;
  }
  const probs: OnnxGateProbs = {
    stoej: 0,
    pakke: 0,
    opgave: 0,
    aendring: 0,
  };
  for (let i = 0; i < labels.length; i += 1) {
    const lbl = labels[i];
    if (lbl) probs[lbl] = probsArr[i] ?? 0;
  }
  const label = labels[bestIdx] ?? "stoej";
  return {
    label,
    confidence: probsArr[bestIdx] ?? 0,
    probs,
  };
}
