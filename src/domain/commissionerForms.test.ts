import { describe, expect, it } from "vitest";
import { describeAudit, parseMatchEdit } from "./commissionerForms";

const NOW = Date.parse("2026-12-10T15:00:00Z");
const cur = { result: "side0", margin: "2&1", playedAt: "2026-12-05T16:00:00.000Z", course: null };
const same = { result: "side0", margin: "2&1", playedOn: "2026-12-05", course: "" };

describe("parseMatchEdit", () => {
  it("returns only what changed", () => {
    expect(parseMatchEdit(same, cur, NOW)).toEqual({ ok: true, changes: {} });
    expect(parseMatchEdit({ ...same, result: "halved", margin: "" }, cur, NOW)).toEqual({ ok: true, changes: { result: "halved", margin: null } });
    expect(parseMatchEdit({ ...same, course: " Muirfield " }, cur, NOW)).toEqual({ ok: true, changes: { course: "Muirfield" } });
  });
  it("moves the date to 16:00 UTC that day, and leaves an unchanged date alone", () => {
    expect(parseMatchEdit({ ...same, playedOn: "2026-12-06" }, cur, NOW)).toEqual({ ok: true, changes: { playedAt: "2026-12-06T16:00:00.000Z" } });
    expect(parseMatchEdit({ ...same, playedOn: "" }, cur, NOW)).toEqual({ ok: true, changes: {} });
  });
  it("rejects bad input", () => {
    expect(parseMatchEdit({ ...same, result: "draw" }, cur, NOW)).toMatchObject({ ok: false });
    expect(parseMatchEdit({ ...same, margin: "<b>" }, cur, NOW)).toMatchObject({ ok: false });
    expect(parseMatchEdit({ ...same, playedOn: "2026-02-30" }, cur, NOW)).toMatchObject({ ok: false });
    expect(parseMatchEdit({ ...same, playedOn: "2026-12-11" }, cur, NOW)).toMatchObject({ ok: false });
    expect(parseMatchEdit({ ...same, course: "x".repeat(81) }, cur, NOW)).toMatchObject({ ok: false });
  });
});

describe("describeAudit", () => {
  it("reads naturally", () => {
    expect(describeAudit({ action: "void_match", targetType: "match", targetId: "4", detail: { reason: "wrong players" } })).toBe("Voided match #4. Reason: wrong players");
    expect(describeAudit({ action: "edit_match", targetType: "match", targetId: "4", detail: { reason: "typo", before: { margin: null }, after: { margin: "1 up" } } }))
      .toBe("Edited match #4 (margin: none → 1 up). Reason: typo");
    expect(describeAudit({ action: "record_vacate", targetType: "vacate", targetId: "1", detail: { belt: "world", players: ["a", "b"] } })).toBe("@a and @b vacated world.");
    expect(describeAudit({ action: "mystery", targetType: "x", targetId: "9", detail: null })).toBe("mystery on x 9.");
  });
});
