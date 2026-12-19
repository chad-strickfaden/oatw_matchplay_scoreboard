import { describe, expect, it } from "vitest";
import { beltOnOffer, parseQuickReport, type QuickContext, type QuickFields } from "./quickReport";

const NOW = Date.parse("2027-06-10T18:00:00Z");
const ctx = (o: Partial<QuickContext> = {}): QuickContext => ({
  viewer: "me", belts: { world: ["champ"], tag: ["t1", "t2"] }, nowMs: NOW, today: "2027-06-10", hasScorecard: false, ...o,
});
const f = (o: Partial<QuickFields> = {}): QuickFields => ({
  format: "singles", partner: "", opp1: "them", opp2: "", outcome: "won", belt: "", tagFormat: "",
  playedOn: "", margin: "", course: "", forfeit: "", ...o,
});
const value = (r: ReturnType<typeof parseQuickReport>) => { if (!r.ok) throw new Error(JSON.stringify(r.errors)); return r.value; };
const errors = (r: ReturnType<typeof parseQuickReport>) => { if (r.ok) throw new Error("expected errors"); return r.errors; };

describe("quick report", () => {
  it("needs only the opponent and who won; the date defaults to today", () => {
    expect(value(parseQuickReport(f(), ctx()))).toEqual({
      format: "singles", side0: ["me"], side1: ["them"], result: "side0", playedAt: "2027-06-10T16:00:00.000Z",
    });
    expect(value(parseQuickReport(f({ outcome: "lost" }), ctx())).result).toBe("side1");
    expect(value(parseQuickReport(f({ outcome: "halved" }), ctx())).result).toBe("halved");
  });

  it("asks for the opponent and the outcome", () => {
    const e = errors(parseQuickReport(f({ opp1: "", outcome: "" }), ctx()));
    expect(e.opp1).toBeDefined();
    expect(e.outcome).toBeDefined();
    expect(errors(parseQuickReport(f({ opp1: "me" }), ctx())).form).toMatch(/only appear once/);
  });

  it("tag matches need a partner and two opponents", () => {
    const e = errors(parseQuickReport(f({ format: "tag" }), ctx()));
    expect(e.partner).toBeDefined();
    expect(e.opp2).toBeDefined();
    expect(value(parseQuickReport(f({ format: "tag", partner: "pal", opp2: "other" }), ctx()))).toMatchObject({
      format: "tag", side0: ["me", "pal"], side1: ["them", "other"],
    });
  });

  it("a title match needs a scorecard, and the holders are always side1", () => {
    const challenger = f({ opp1: "champ", belt: "world" });
    expect(errors(parseQuickReport(challenger, ctx())).scorecard).toMatch(/scorecard/);
    expect(value(parseQuickReport(challenger, ctx({ hasScorecard: true })))).toMatchObject({
      beltId: "world", side0: ["me"], side1: ["champ"], result: "side0",
    });
    // The champ reports his own successful defense.
    expect(value(parseQuickReport(f({ belt: "world" }), ctx({ viewer: "champ", hasScorecard: true })))).toMatchObject({
      side0: ["them"], side1: ["champ"], result: "side1",
    });
    expect(errors(parseQuickReport(f({ belt: "world" }), ctx({ hasScorecard: true }))).belt).toMatch(/neither side holds it/);
  });

  it("a tag title match records the format the challengers picked", () => {
    const tagTitle = f({ format: "tag", partner: "pal", opp1: "t1", opp2: "t2", belt: "tag" });
    expect(errors(parseQuickReport(tagTitle, ctx({ hasScorecard: true }))).tagFormat).toBeDefined();
    expect(value(parseQuickReport({ ...tagTitle, tagFormat: "alt_shot" }, ctx({ hasScorecard: true })))).toMatchObject({
      beltId: "tag", tagFormat: "alt_shot",
    });
  });

  it("offers a belt only when one side holds it or it is vacant", () => {
    const belts = { world: ["champ"], tag: undefined };
    expect(beltOnOffer("singles", ["me"], ["champ"], belts)).toEqual({ beltId: "world", holders: "theirs" });
    expect(beltOnOffer("singles", ["me"], ["them"], belts)).toBeNull();
    expect(beltOnOffer("tag", ["a", "b"], ["c", "d"], belts)).toEqual({ beltId: "tag", holders: "vacant" });
  });
});
