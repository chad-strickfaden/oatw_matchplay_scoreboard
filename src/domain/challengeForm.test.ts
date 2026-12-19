import { describe, expect, it } from "vitest";
import { parseChallengeFields, type ChallengeContext, type ChallengeFields } from "./challengeForm";

const ctx = (o: Partial<ChallengeContext> = {}): ChallengeContext => ({
  viewer: "me",
  belts: { world: ["champ"], secondary: undefined, tag: ["x", "y"] },
  nowMs: Date.parse("2026-12-10T15:00:00Z"),
  today: "2026-12-10",
  ...o,
});
const f = (o: Partial<ChallengeFields> = {}): ChallengeFields => ({
  belt: "", format: "singles", partner: "", opp1: "them", opp2: "", url: "https://board.test/t/1", postedOn: "2026-12-09", ...o,
});
const errs = (r: ReturnType<typeof parseChallengeFields>) => (r.ok ? {} : r.errors);

describe("parseChallengeFields", () => {
  it("builds a plain singles challenge", () => {
    expect(parseChallengeFields(f(), ctx())).toEqual({
      ok: true,
      value: { format: "singles", side0: ["me"], side1: ["them"], discourseUrl: "https://board.test/t/1", postedAt: "2026-12-09T16:00:00.000Z" },
    });
  });

  it("targets the holder of a belt whatever the browser sent, and fixes the format", () => {
    const r = parseChallengeFields(f({ belt: "world", format: "dual", opp1: "someone-else" }), ctx());
    expect(r).toMatchObject({ ok: true, value: { beltId: "world", format: "singles", side1: ["champ"] } });
    const tag = parseChallengeFields(f({ belt: "tag", partner: "pal" }), ctx());
    expect(tag).toMatchObject({ ok: true, value: { format: "tag", side0: ["me", "pal"], side1: ["x", "y"] } });
  });

  it("lets you pick the opponent for a vacant belt", () => {
    expect(parseChallengeFields(f({ belt: "secondary" }), ctx())).toMatchObject({ ok: true, value: { side1: ["them"] } });
    expect(errs(parseChallengeFields(f({ belt: "secondary", opp1: "" }), ctx()))).toHaveProperty("opp1");
  });

  it("rejects unknown belts, the holder challenging themself and repeat players", () => {
    expect(errs(parseChallengeFields(f({ belt: "nope" }), ctx()))).toHaveProperty("belt");
    expect(errs(parseChallengeFields(f({ belt: "world" }), ctx({ viewer: "champ" })))).toMatchObject({ form: expect.stringMatching(/already hold/) });
    expect(errs(parseChallengeFields(f({ opp1: "me" }), ctx()))).toMatchObject({ form: expect.stringMatching(/only appear once/) });
  });

  it("needs a partner and two opponents for dual and tag", () => {
    const e = errs(parseChallengeFields(f({ format: "dual" }), ctx()));
    expect(e).toHaveProperty("partner");
    expect(errs(parseChallengeFields(f({ format: "dual", partner: "p" }), ctx()))).toHaveProperty("opp2");
    expect(parseChallengeFields(f({ format: "dual", partner: "p", opp2: "t2" }), ctx())).toMatchObject({
      ok: true, value: { side0: ["me", "p"], side1: ["them", "t2"] },
    });
  });

  it("validates the post link, including the league's own board", () => {
    expect(errs(parseChallengeFields(f({ url: "" }), ctx()))).toHaveProperty("url");
    // Under the live rules the post is optional: no link, no error, and a bad link is still refused.
    expect(parseChallengeFields(f({ url: "" }), { ...ctx(), urlOptional: true })).toMatchObject({ ok: true, value: { discourseUrl: "" } });
    expect(errs(parseChallengeFields(f({ url: "nope" }), { ...ctx(), urlOptional: true }))).toHaveProperty("url");
    expect(errs(parseChallengeFields(f({ url: "javascript:alert(1)" }), ctx()))).toHaveProperty("url");
    const need = ctx({ requiredOrigin: "https://board.test" });
    expect(parseChallengeFields(f(), need).ok).toBe(true);
    expect(errs(parseChallengeFields(f({ url: "https://evil.test/t/1" }), need))).toMatchObject({ url: expect.stringMatching(/board.test/) });
    expect(errs(parseChallengeFields(f({ url: "https://board.test.evil.test/t/1" }), need))).toHaveProperty("url");
  });

  it("checks the post date, and never stamps a post in the future", () => {
    expect(errs(parseChallengeFields(f({ postedOn: "2026-12-11" }), ctx()))).toHaveProperty("postedOn");
    expect(errs(parseChallengeFields(f({ postedOn: "2026-02-30" }), ctx()))).toHaveProperty("postedOn");
    const today = parseChallengeFields(f({ postedOn: "2026-12-10" }), ctx({ nowMs: Date.parse("2026-12-10T13:00:00Z") }));
    expect(today).toMatchObject({ ok: true, value: { postedAt: "2026-12-10T13:00:00.000Z" } });
  });
});
