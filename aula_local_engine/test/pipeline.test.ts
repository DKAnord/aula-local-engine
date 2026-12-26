import { describe, expect, it } from "vitest";
import {
  htmlToStructuredText,
  inferIsoWeekFromText,
} from "../src/html-clean.js";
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
      res.parentTasks.some((a) =>
        /skrive jer på/i.test(`${a.title} ${a.quote}`),
      ),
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

  it("defaults omitted message kind to 'message' and degrades malformed publishedAt safely", async () => {
    const res = await runReconcilePipeline(
      {
        today: "2026-12-01",
        children: [{ name: "Emil", institutionType: "school" }],
        messages: [
          {
            id: "m-1",
            child: "Emil",
            publishedAt: "not-an-iso-date",
            title: "Besked",
            text: "Husk svømmetøj onsdag d. 2/12.",
          } as unknown as {
            id: string;
            kind: "message";
            child: string;
            publishedAt: string;
            title: string;
            text: string;
          },
        ],
        notes: [
          {
            id: "n-1",
            child: "Emil",
            publishedAt: "30/02/2026",
            text: "Husk madpakke torsdag d. 3/12.",
          },
        ],
      },
      null,
      false,
    );

    expect(res.ok).toBe(true);
    expect(res.postSummaries[0]?.kind).toBe("message");
    expect(res.actions.some((a) => a.sourceKey === "th:m-1")).toBe(true);
    expect(res.actions.some((a) => a.sourceKey === "manual:n-1")).toBe(true);
  });
});
