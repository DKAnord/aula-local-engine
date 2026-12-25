import type { OnnxGateScore } from "skole-parser";
import { describe, expect, it } from "vitest";
import {
  extractWithOptionalOnnx,
  type OnnxGateLike,
} from "../src/pipeline-helpers.js";
import { runParseTextPipeline, runReconcilePipeline } from "../src/pipeline.js";

describe("ONNX gate parity for photo skip and message triage", () => {
  function createMockOnnx(
    scoreForText: (text: string) => OnnxGateScore,
  ): { runner: OnnxGateLike; seenBatches: string[][] } {
    const seenBatches: string[][] = [];
    const runner: OnnxGateLike = {
      async ensureReady() {
        return true;
      },
      async classifyBatch(texts: string[]) {
        seenBatches.push([...texts]);
        return texts.map((t) => scoreForText(t));
      },
      getThresholds() {
        return { noiseThreshold: 0.8, rescueThreshold: 0.99 };
      },
    };
    return { runner, seenBatches };
  }

  const KEEP_PAKKE: OnnxGateScore = {
    label: "pakke",
    confidence: 0.95,
    probs: { stoej: 0.02, pakke: 0.95, opgave: 0.02, aendring: 0.01 },
  };

  const RESCUE_OPGAVE: OnnxGateScore = {
    label: "opgave",
    confidence: 0.995,
    probs: { stoej: 0.002, pakke: 0.001, opgave: 0.995, aendring: 0.002 },
  };

  it("passes raw (quote || title) without duplicating title + quote and skips hard-anchored items", async () => {
    const { runner, seenBatches } = createMockOnnx(() => KEEP_PAKKE);
    const res = await extractWithOptionalOnnx(
      [
        "Onsdag d. 2/12 tager klassen på tur til Naturcenteret. Husk madpakke og varmt tøj.",
        "Betal 50 kr på MobilePay Box 1234AB senest torsdag d. 3/12.",
      ].join("\n\n"),
      {
        today: "2026-12-01",
        child: "Emil",
        source: "prose",
        subjectHint: "Uge 49 info",
      },
      runner,
      true,
    );

    expect(res.onnxApplied).toBe(true);
    expect(seenBatches).toHaveLength(1);
    const sent = seenBatches[0] ?? [];
    expect(sent.length).toBeGreaterThan(0);
    // Hard-anchored MobilePay/deadline payment must not be sent to ONNX
    expect(sent.some((t) => /1234AB/i.test(t))).toBe(false);
    // Unanchored heuristic item must be sent as raw quote only (no prepended title duplication)
    const tripAction = res.actions.find((a) => a.date === "2026-12-02");
    expect(tripAction).toBeDefined();
    expect(sent).toContain((tripAction!.quote || tripAction!.title).trim());
    if (
      tripAction!.title &&
      tripAction!.quote &&
      tripAction!.title !== tripAction!.quote
    ) {
      expect(sent).not.toContain(
        `${tripAction!.title} ${tripAction!.quote}`.trim(),
      );
    }
  });

  it("skips ONNX completely for source='photo' in parseText and OCR notes in reconcile", async () => {
    const { runner, seenBatches } = createMockOnnx(() => RESCUE_OPGAVE);

    const parsed = await runParseTextPipeline(
      {
        today: "2026-12-01",
        child: "Maja",
        source: "photo",
        normalizeOcr: true,
        text: "Onsdag d. 2/12 mangler der stadig en forælder til at bage boller til klassen.",
        useOnnxGate: true,
      },
      runner,
      true,
    );
    expect(parsed.onnxGateApplied).toBe(false);

    const rec = await runReconcilePipeline(
      {
        today: "2026-12-01",
        useOnnxGate: true,
        children: [{ name: "Maja", institutionType: "school" }],
        notes: [
          {
            id: "ocr-1",
            child: "Maja",
            isOcr: true,
            text: "Onsdag d. 2/12 mangler der stadig en forælder til at bage boller til klassen.",
          },
        ],
      },
      runner,
      true,
    );
    expect(rec.onnxGateApplied).toBe(false);
    expect(seenBatches).toHaveLength(0);
  });

  it("runs messages as source='prose' (stripping Ugebrev subjectHint) and applies stale/menu/short ONNX rescue pre-triage", async () => {
    const { runner, seenBatches } = createMockOnnx(() => RESCUE_OPGAVE);
    const res = await runReconcilePipeline(
      {
        today: "2026-12-11",
        useOnnxGate: true,
        children: [{ name: "Emil", institutionType: "school" }],
        posts: [
          {
            id: "menu-1",
            kind: "post",
            child: "Emil",
            publishedAt: "2026-12-10T09:00:00+01:00",
            title: "Madplan uge 51",
            text: "Mandag: Boller i karry. Tirsdag: Rugbrød og frikadeller. Onsdag: Pasta med kødsovs.",
          },
          {
            id: "stale-1",
            kind: "post",
            child: "Emil",
            publishedAt: "2026-11-10T09:00:00+01:00",
            title: "Gammel besked",
            text: "Der mangler stadig en frivillig til at hjælpe med kaffe ved arrangementet d. 17/12.",
          },
          {
            id: "short-1",
            kind: "post",
            child: "Emil",
            publishedAt: "2026-12-10T09:00:00+01:00",
            title: "Kort",
            text: "Tak for i dag",
          },
        ],
        messages: [
          {
            id: "msg-1",
            kind: "message",
            child: "Emil",
            publishedAt: "2026-12-10T10:00:00+01:00",
            title: "Ugebrev uge 51",
            text: "Torsdag d. 17/12 ville det være en stor hjælp hvis en forælder vil bage en kage til klassen.",
          },
        ],
      },
      runner,
      true,
    );

    // Menu, >21d stale, and <15 char posts must never produce ONNX rescue actions
    expect(res.postSummaries.find((s) => s.id === "menu-1")?.actionCount).toBe(
      0,
    );
    expect(res.postSummaries.find((s) => s.id === "stale-1")?.actionCount).toBe(
      0,
    );
    expect(res.postSummaries.find((s) => s.id === "short-1")?.actionCount).toBe(
      0,
    );

    // Fresh message runs as source='prose', strips 'Ugebrev ...' subjectHint, and allows ONNX rescue
    expect(res.onnxGateApplied).toBe(true);
    expect(res.onnxRescuedCount).toBeGreaterThanOrEqual(1);
    const msgActions = res.actions.filter((a) => a.sourceKey === "th:msg-1");
    expect(msgActions.length).toBeGreaterThanOrEqual(1);
    expect(msgActions.every((a) => a.source === "prose")).toBe(true);
    expect(msgActions.some((a) => /^Ugebrev uge 51/i.test(a.title))).toBe(
      false,
    );
    // Only the fresh message (not menu/stale/short) should have triggered ONNX classifyBatch
    expect(seenBatches).toHaveLength(1);
  });
});

describe("reconcile security & per-child isolation", () => {
  it("prevents prototype pollution via __proto__/constructor lesson dates and child names", async () => {
    const res = await runReconcilePipeline(
      {
        today: "2026-12-01",
        children: [
          {
            name: "Emil",
            timetableLessons: [
              { date: "__proto__", subject: "Idræt" },
              { date: "constructor", subject: "Svømning" },
              { date: "2026-02-30", subject: "Idræt" },
              { date: "2026-12-02", subject: "Idræt" },
            ],
          },
          {
            name: "__proto__",
            timetableLessons: [{ date: "2026-12-02", subject: "Svømning" }],
          },
        ],
      },
      null,
      false,
    );

    expect(({} as Record<string, unknown>).Emil).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty("Emil");
    expect(Object.getPrototypeOf(res.lessonsByDate)).toBeNull();
    expect(Object.keys(res.lessonsByDate)).toEqual(["2026-12-02"]);
    expect(res.children.map((c) => c.name)).toEqual(["Emil"]);
  });

  it("scopes enabledGearRules per child without bleeding custom rules to siblings", async () => {
    const res = await runReconcilePipeline(
      {
        today: "2026-12-01",
        children: [
          {
            name: "Emil",
            enabledGearRules: ["idraet"],
            timetableLessons: [
              { date: "2026-12-02", subject: "Idræt" },
              { date: "2026-12-03", subject: "Svømning" },
            ],
          },
          {
            name: "Maja",
            // Uses default (all rules) — must NOT be restricted by Emil's ["idraet"]
            timetableLessons: [
              { date: "2026-12-02", subject: "Idræt" },
              { date: "2026-12-03", subject: "Svømning" },
            ],
          },
        ],
      },
      null,
      false,
    );

    const emilHusk = res.husk.filter((a) => a.child === "Emil");
    const majaHusk = res.husk.filter((a) => a.child === "Maja");
    expect(emilHusk.some((a) => /idræt/i.test(a.title))).toBe(true);
    expect(emilHusk.some((a) => /(?:badetøj|svøm)/i.test(a.title))).toBe(false);
    expect(majaHusk.some((a) => /idræt/i.test(a.title))).toBe(true);
    expect(majaHusk.some((a) => /(?:badetøj|svøm)/i.test(a.title))).toBe(true);
  });
});
