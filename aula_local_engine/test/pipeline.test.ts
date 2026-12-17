import type { OnnxGateScore } from "skole-parser";
import { describe, expect, it } from "vitest";
import { htmlToStructuredText, inferIsoWeekFromText } from "../src/html-clean.js";
import {
  extractWithOptionalOnnx,
  type OnnxGateLike,
} from "../src/pipeline-helpers.js";
import { runParseTextPipeline, runReconcilePipeline } from "../src/pipeline.js";

describe("htmlToStructuredText & week inference", () => {
  it("preserves Danish entities and headings from EasyIQ HTML", () => {
    const html =
      "<h2>Uge 49</h2><h3>Generelt om ugen</h3><p>Husk madpakke &amp; varmt t&oslash;j p&aring; fredag.</p><h3>Mandag 30/11</h3><p>08:00-08:45 Idr&aelig;t</p>";
    const text = htmlToStructuredText(html);
    expect(text).toContain("Uge 49");
    expect(text).toContain("Husk madpakke & varmt tøj på fredag.");
    expect(text).toContain("08:00-08:45 Idræt");
    expect(inferIsoWeekFromText(text, "2026-11-30", "denne_uge")).toBe(
      "2026-W49",
    );
  });
});

describe("runReconcilePipeline (zero-cloud local engine)", () => {
  it("extracts packing items, parent tasks, and suppresses cancelled PE across posts & timetable", async () => {
    const res = await runReconcilePipeline(
      {
        today: "2026-12-01",
        isEveningWindow: false,
        children: [
          {
            name: "Emil",
            institutionType: "school",
            presenceState: "Tjekket ud",
            weekPlans: [
              {
                weekKey: "denne_uge",
                isoWeek: "2026-W49",
                provider: "EasyIQ",
                html: [
                  "<h3>Generelt om ugen</h3>",
                  "<p>Husk at betale 50 kr. til klassekassen på MobilePay Box 1234AB senest torsdag 3/12.</p>",
                  "<h3>Onsdag 2/12</h3>",
                  "<p>Vi tager på tur til Naturcenteret med bus. Husk madpakke, drikkedunk og varmt tøj.</p>",
                  "<h3>Torsdag 3/12</h3>",
                  "<p>08:00-08:45 Bevægelse i gården.</p>",
                ].join(""),
              },
            ],
            timetableLessons: [
              { date: "2026-12-04", subject: "Idræt" },
              { date: "2026-12-03", subject: "Bevægelse" },
            ],
          },
        ],
        posts: [
          {
            id: "501",
            kind: "post",
            child: "Emil",
            publishedAt: "2026-12-01T09:00:00+01:00",
            title: "Ingen idræt på fredag",
            html: "<p>Hej forældre, idræt er aflyst fredag d. 4/12 pga. julehygge i klassen.</p>",
          },
          {
            id: "502",
            kind: "post",
            child: "Emil",
            publishedAt: "2026-12-01T10:00:00+01:00",
            title: "God weekend fra kontoret",
            html: "<p>Vi ønsker alle en dejlig uge på skolen. Venlig hilsen kontoret.</p>",
          },
        ],
      },
      null,
      false,
    );

    expect(res.ok).toBe(true);
    expect(res.children[0]).toEqual({
      name: "Emil",
      showTomorrow: true,
      flipReason: "picked_up",
      activeDay: "2026-12-02",
      activeDayLabel: "I morgen",
      isWeekendRollover: false,
      pickedUpShort: null,
    });

    // PE clothes reminder on Friday 4/12 must be suppressed by the post cancellation
    expect(
      res.husk.some(
        (a) =>
          a.date === "2026-12-04" &&
          a.type === "husk" &&
          /idræt/i.test(a.title),
      ),
    ).toBe(false);
    // And the cancellation itself should be surfaced as an `aendring`
    expect(
      res.actions.some(
        (a) => a.date === "2026-12-04" && a.type === "aendring",
      ),
    ).toBe(true);

    // Movement ("Bevægelse") must never trigger PE clothes
    expect(
      res.husk.some((a) => a.date === "2026-12-03" && /idræt/i.test(a.title)),
    ).toBe(false);

    // Wednesday trip + packing must be captured
    expect(res.actions.some((a) => a.date === "2026-12-02")).toBe(true);

    // Payment deadline must land in parentTasks
    expect(
      res.parentTasks.some(
        (a) => a.mobilePayBox === "1234AB" || a.amountDkk === 50,
      ),
    ).toBe(true);

    // Silent inbox triage: post 501 relevant, post 502 irrelevant
    const s501 = res.postSummaries.find((s) => s.id === "501");
    const s502 = res.postSummaries.find((s) => s.id === "502");
    expect(s501?.relevant).toBe(true);
    expect(s502?.relevant).toBe(false);
  });

  it("handles ad-hoc OCR birthday flyer text cleanly", async () => {
    const res = await runParseTextPipeline(
      {
        today: "2026-11-26",
        child: "Maja",
        source: "photo",
        normalizeOcr: true,
        text: "| Invitation til fødsels-\ndag |\nFredag d. l8/l2 kl. l4:OO-l6:OO\nSU senest d. l0/l2 på 12345678",
      },
      null,
      false,
    );
    expect(res.actions).toHaveLength(1);
    expect(res.actions[0]?.type).toBe("foedselsdag");
    expect(res.actions[0]?.date).toBe("2026-12-18");
    expect(res.actions[0]?.deadline).toBe("2026-12-10");
    expect(res.actions[0]?.rsvpPhone).toBe("12345678");
  });

  it("routes parent sign-up reminders to parentTasks and suppresses retrospective praise posts", async () => {
    const res = await runReconcilePipeline(
      {
        today: "2026-12-11",
        isEveningWindow: false,
        children: [
          {
            name: "Emil",
            institutionType: "school",
            weekPlans: [
              {
                weekKey: "denne_uge",
                isoWeek: "2026-W50",
                provider: "EasyIQ",
                html: [
                  "<h3>Generelt om ugen</h3>",
                  "<p>Torsdag d. 17/12 holder vi fælles morgenmad i klassen. Tilmeldingslisten hænger på opslagstavlen ved døren. Husk at skrive jer på.</p>",
                ].join(""),
              },
            ],
          },
        ],
        posts: [
          {
            id: "503",
            kind: "post",
            publishedAt: "2026-12-10T10:00:00+01:00",
            title: "Ugens hilsen fra klassen",
            html: "<p>Hvor var Luciaoptoget bare fint! Tak for en rigtig dejlig dag i skolen.</p>",
          },
          {
            id: "504",
            kind: "post",
            publishedAt: "2026-12-11T12:00:00+01:00",
            title: "Ugebrev fra skolen",
            html: "<p>Først så vi 3. klasserne gå Lucia, det var så smukt.</p>",
          },
        ],
      },
      null,
      false,
    );

    expect(
      res.parentTasks.some((a) => /skrive jer på/i.test(`${a.title} ${a.quote}`)),
    ).toBe(true);
    expect(
      res.husk.some((a) => /skrive jer på/i.test(`${a.title} ${a.quote}`)),
    ).toBe(false);

    const praisePost = res.postSummaries.find((s) => s.id === "503");
    expect(praisePost?.relevant).toBe(false);
    expect(praisePost?.actionCount).toBe(0);

    const smuktPost = res.postSummaries.find((s) => s.id === "504");
    expect(smuktPost?.relevant).toBe(false);
    expect(smuktPost?.actionCount).toBe(0);
  });

  it("suppresses routine template weekplan gear reminders on Danish Christmas holidays (v0.3.5+)", async () => {
    const res = await runReconcilePipeline(
      {
        today: "2026-12-17",
        isEveningWindow: false,
        children: [
          {
            name: "Emil",
            institutionType: "school",
            weekPlans: [
              {
                weekKey: "naeste_uge",
                isoWeek: "2026-W52",
                provider: "EasyIQ",
                html: [
                  "<h3>Torsdag</h3><p>Husk biblioteksbøger.</p>",
                  "<h3>Fredag</h3><p>Husk idrætstøj.</p>",
                ].join(""),
              },
            ],
          },
        ],
      },
      null,
      false,
    );

    const holidayItems = res.husk.filter(
      (a) => a.date === "2026-12-24" || a.date === "2026-12-25",
    );
    expect(holidayItems).toHaveLength(0);
  });

  it("uses skole-parser SSOT for 'Gået' flip, weekend rollover, timetable consolidation, and pickedUpShort", async () => {
    const res = await runReconcilePipeline(
      {
        today: "2026-12-11",
        isEveningWindow: false,
        children: [
          {
            name: "Emil",
            institutionType: "school",
            presenceState: "Gået",
            pickedUpBy: "Anders Jensen (Far)",
            timetableLessons: [
              {
                date: "2026-12-14",
                subject: "IDR, VIKAR: Mette Madsen",
                start: "08:00",
                end: "08:45",
                note: "Hal 1",
              },
              {
                date: "2026-12-14",
                subject: "PÆD, Søren Holm",
                start: "08:00",
                end: "08:45",
                note: "12",
              },
              {
                date: "2026-12-14",
                subject: "IDR, VIKAR: Mette Madsen",
                start: "08:45",
                end: "09:30",
                note: "Hal 1",
              },
            ],
          },
        ],
      },
      null,
      false,
    );

    expect(res.activeDay).toBe("2026-12-14");
    expect(res.activeDayLabel).toBe("Mandag 14/12");
    expect(res.isWeekendRollover).toBe(true);
    expect(res.children[0]).toMatchObject({
      name: "Emil",
      showTomorrow: true,
      flipReason: "picked_up",
      activeDay: "2026-12-14",
      activeDayLabel: "Mandag 14/12",
      isWeekendRollover: true,
      pickedUpShort: "Far",
    });
    expect(res.lessonsByDate["2026-12-14"]?.Emil).toEqual([
      { subject: "Idræt", start: "08:00", end: "09:30", note: "Hal 1" },
    ]);
    expect(res.husk.some((a) => /idræt/i.test(a.title))).toBe(true);
  });
});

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
    if (tripAction!.title && tripAction!.quote && tripAction!.title !== tripAction!.quote) {
      expect(sent).not.toContain(`${tripAction!.title} ${tripAction!.quote}`.trim());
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
    expect(res.postSummaries.find((s) => s.id === "menu-1")?.actionCount).toBe(0);
    expect(res.postSummaries.find((s) => s.id === "stale-1")?.actionCount).toBe(0);
    expect(res.postSummaries.find((s) => s.id === "short-1")?.actionCount).toBe(0);

    // Fresh message runs as source='prose', strips 'Ugebrev ...' subjectHint, and allows ONNX rescue
    expect(res.onnxGateApplied).toBe(true);
    expect(res.onnxRescuedCount).toBeGreaterThanOrEqual(1);
    const msgActions = res.actions.filter((a) => a.sourceKey === "th:msg-1");
    expect(msgActions.length).toBeGreaterThanOrEqual(1);
    expect(msgActions.every((a) => a.source === "prose")).toBe(true);
    expect(msgActions.some((a) => /^Ugebrev uge 51/i.test(a.title))).toBe(false);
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
