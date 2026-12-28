import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { OnnxGateRunner } from "../src/onnx-gate.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const MODELS_DIR = join(HERE, "..", "models");
const TEST_MODEL_PATH = process.env.SKOLE_GATE_TEST_MODEL ?? "";
const HAS_LIVE_MODEL = Boolean(TEST_MODEL_PATH && existsSync(TEST_MODEL_PATH));

describe("OnnxGateRunner (skole-gate-da)", () => {
  it("fails gracefully to heuristic-only when model file is absent", async () => {
    const runner = new OnnxGateRunner(MODELS_DIR, true, "");
    const ready = await runner.ensureReady();
    expect(ready).toBe(false);
    expect(runner.getStatus().ready).toBe(false);
    expect(runner.getStatus().error).toBe("model_missing");
  });

  it("enforces model_meta.json SHA-256 verification when MODEL_FILE_PATH override is used", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "skole-gate-override-"));
    try {
      const fakeModel = join(tmpDir, "skole-gate-da-fp16.onnx");
      writeFileSync(fakeModel, "not-a-valid-onnx-binary");

      const runner = new OnnxGateRunner(MODELS_DIR, true, fakeModel);
      expect(runner.isAssetPresent()).toBe(true);
      expect(await runner.ensureReady()).toBe(false);
      expect((await runner.getStatusAsync()).ready).toBe(false);
      expect((await runner.getStatusAsync()).error).toBe("model_sha256_mismatch");
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("maps corrupt or incomplete model_meta.json to allowlisted init_failed error code", async () => {
    const tmpDir = mkdtempSync(join(tmpdir(), "skole-gate-corrupt-"));
    try {
      writeFileSync(join(tmpDir, "model_meta.json"), "{not-json");
      writeFileSync(join(tmpDir, "vocab.txt"), "[UNK]\n");
      writeFileSync(join(tmpDir, "skole-gate-da-fp16.onnx"), "stub");

      const runner = new OnnxGateRunner(tmpDir, true);
      expect(await runner.ensureReady()).toBe(false);
      const status = await runner.getStatusAsync();
      expect(status.ready).toBe(false);
      expect(status.error).toBe("init_failed");
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it.skipIf(!HAS_LIVE_MODEL)(
    "loads and classifies Danish school sentences live when SKOLE_GATE_TEST_MODEL is provided",
    async () => {
      const tmpDir = mkdtempSync(join(tmpdir(), "skole-gate-test-"));
      try {
        copyFileSync(join(MODELS_DIR, "vocab.txt"), join(tmpDir, "vocab.txt"));
        copyFileSync(
          join(MODELS_DIR, "model_meta.json"),
          join(tmpDir, "model_meta.json"),
        );
        const runner = new OnnxGateRunner(tmpDir, true, TEST_MODEL_PATH);
        expect(await runner.ensureReady()).toBe(true);
        const scores = await runner.classifyBatch([
          "Indbetal 150 kr til MobilePay Box 1234AB senest fredag.",
          "Vi havde en dejlig tur i skoven i sidste uge.",
        ]);
        expect(scores).toHaveLength(2);
        expect(scores[0]?.label).toBe("opgave");
        expect(scores[1]?.label).toBe("stoej");
      } finally {
        rmSync(tmpDir, { recursive: true, force: true });
      }
    },
  );
});
