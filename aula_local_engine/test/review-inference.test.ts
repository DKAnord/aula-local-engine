import { expect, it } from "vitest";
import { runParseTextPipeline } from "../src/pipeline.js";
import type { OnnxGateLike } from "../src/pipeline-helpers.js";

it("reports heuristic provenance when every inference batch failed", async () => {
  let inputs = 0;
  const runner: OnnxGateLike = {
    async ensureReady() { return true; },
    async classifyBatch(texts) {
      inputs += texts.length;
      return texts.map(() => null);
    },
    getThresholds() { return { noiseThreshold: 0.8, rescueThreshold: 0.99 }; },
  };
  const request = {
    today: "2026-12-01",
    text: "Onsdag d. 2/12 tager klassen på tur til Naturcenteret. Husk madpakke og varmt tøj.",
  };
  const baseline = await runParseTextPipeline(request, null, false);
  const result = await runParseTextPipeline(request, runner, true);
  expect(inputs).toBeGreaterThan(0);
  expect(result.actions.length).toBeGreaterThan(0);
  expect(result.onnxGateApplied).toBe(false);
  expect(result.actions).toEqual(baseline.actions);
});
