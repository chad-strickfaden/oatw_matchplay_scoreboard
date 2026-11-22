import { describe, expect, it } from "vitest";
import { etDay, needsScorecard, parseReportFields, type ReportFields } from "./reportForm";

const NOW = Date.parse("2026-12-10T15:00:00Z");
const open = { beltId: null, postedAt: "2026-12-01T14:00:00Z" };
const title = { beltId: "world", postedAt: "2026-12-01T14:00:00Z" };
const fields = (over: Partial<ReportFields> = {}): ReportFields => ({
  playedOn: "2026-12-08", result: "side0", margin: "", course: "", forfeit: "", ...over,
});

describe("parseReportFields", () => {
  it("accepts a plain result and stores the day at 16:00 UTC", () => {
    const r = parseReportFields(fields({ margin: " 2&1 ", course: " Muirfield " }), open, NOW, false);
    expect(r).toEqual({
      ok: true,
      value: { playedAt: "2026-12-08T16:00:00.000Z", result: "side0", margin: "2&1", course: "Muirfield" },
    });
  });

  it("rejects bad, impossible, future and pre-challenge dates", () => {
    const err = (playedOn: string) => {
      const r = parseReportFields(fields({ playedOn }), open, NOW, false);
      return r.ok ? null : r.errors.playedOn;
    };
    expect(err("")).toMatch(/Pick the day/);
    expect(err("12/08/2026")).toMatch(/Pick the day/);
    expect(err("2026-02-31")).toMatch(/not a real date/);
    expect(err("2026-12-11")).toMatch(/future/);
    expect(err("2026-11-30")).toMatch(/before the challenge/);
    expect(err("2026-12-10")).toBeNull(); // today (ET) is fine
    expect(err("2026-12-01")).toBeNull(); // the day it was posted is fine
  });

  it("uses the Eastern day, not the UTC day", () => {
    // 02:00 UTC on the 11th is still the 10th in New York.
    const late = Date.parse("2026-12-11T02:00:00Z");
    expect(etDay(late)).toBe("2026-12-10");
    expect(parseReportFields(fields({ playedOn: "2026-12-10" }), open, late, false).ok).toBe(true);
  });

  it("needs a valid result", () => {
    const r = parseReportFields(fields({ result: "" }), open, NOW, false);
    expect(r.ok).toBe(false);
    const bad = parseReportFields(fields({ result: "draw" }), open, NOW, false);
    expect(bad.ok).toBe(false);
  });

  it("requires a scorecard for a title match unless it ended by forfeit", () => {
    const missing = parseReportFields(fields(), title, NOW, false);
    expect(missing).toMatchObject({ ok: false, errors: { scorecard: expect.stringMatching(/scorecard/) } });
    expect(parseReportFields(fields(), title, NOW, true).ok).toBe(true);
    expect(parseReportFields(fields({ forfeit: "forfeit" }), title, NOW, false).ok).toBe(true);
    expect(needsScorecard("world", false)).toBe(true);
    expect(needsScorecard("world", true)).toBe(false);
    expect(needsScorecard(null, false)).toBe(false);
  });

  it("does not let a forfeit be halved", () => {
    const r = parseReportFields(fields({ result: "halved", forfeit: "forfeit" }), open, NOW, false);
    expect(r).toMatchObject({ ok: false, errors: { result: expect.stringMatching(/forfeit/) } });
  });

  it("limits the margin format and the course length", () => {
    expect(parseReportFields(fields({ margin: "<script>" }), open, NOW, false).ok).toBe(false);
    expect(parseReportFields(fields({ margin: "1 up" }), open, NOW, false).ok).toBe(true);
    expect(parseReportFields(fields({ course: "x".repeat(81) }), open, NOW, false).ok).toBe(false);
  });
});

import { resultLine, sideLabel } from "./reportForm";

describe("resultLine", () => {
  it("reads naturally for each outcome", () => {
    expect(resultLine("Alpha", "Bravo", "side0", "2&1", null)).toBe("Alpha beat Bravo 2&1");
    expect(resultLine("Alpha", "Bravo", "side1", null, null)).toBe("Bravo beat Alpha");
    expect(resultLine("Alpha", "Bravo", "side1", null, "forfeit")).toBe("Bravo beat Alpha by forfeit");
    expect(resultLine("Alpha", "Bravo", "halved", null, null)).toBe("Alpha and Bravo halved the match");
    expect(sideLabel([{ displayName: "A" }, { displayName: "B" }])).toBe("A & B");
  });
});
