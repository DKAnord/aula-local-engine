import { expect, it } from "vitest";
import { validateReconcileBody } from "../src/server-helpers.js";
import { runReconcilePipeline } from "../src/pipeline.js";

it("catches invalid timetable entries before the parser reads them", () => {
  const valid = { date: "2026-12-03", subject: "Idræt" };
  const request = (lesson: unknown) => ({
    today: "2026-12-01",
    children: [{ name: "Emil", timetableLessons: [lesson] }],
  });
  for (const bad of [
    { ...valid, note: 3 }, { ...valid, start: 9 }, { ...valid, end: {} },
    { ...valid, date: "2026-02-31" }, { ...valid, subject: null }, null,
  ]) {
    expect(validateReconcileBody(request(bad))).not.toBeNull();
  }
  expect(validateReconcileBody(request({ ...valid, start: null, note: null }))).toBeNull();
});

it("keeps the integration's week-plan and timetable reminders", async () => {
  const request = {
    today: "2026-12-01",
    isEveningWindow: true,
    children: [{
      name: "Emil",
      weekPlans: [{
        weekKey: "denne_uge" as const,
        isoWeek: "2026-W49",
        html: "<h3>Onsdag 2/12</h3><p>Husk madpakke og varmt tøj til skovtur.</p>",
      }],
      timetableLessons: [{ date: "2026-12-03", subject: "Idræt" }],
    }],
  };
  expect(validateReconcileBody(request)).toBeNull();
  const result = await runReconcilePipeline(request, null, false);
  expect(result.husk.length).toBeGreaterThanOrEqual(2);
});
