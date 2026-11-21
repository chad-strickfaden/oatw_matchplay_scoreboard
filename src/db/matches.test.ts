import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { beforeEach, describe, expect, it } from "vitest";
import { toRankSnapshot } from "@/engine/points";
import { openDb, type Db } from "./client";
import { getStandings, loadEngineInput, saveRankSnapshot } from "./engineData";
import {
  confirmMatch, createChallenge, editMatch, forceConfirmMatch, recordVacate, reportMatch,
  respondToChallenge, RuleError, voidMatch, type NewChallenge, type NewMatch,
} from "./matches";
import { seedIfEmpty } from "./seedLib";
import { auditLog, challenges, matches, players } from "./schema";

// Seeded players: strickfaden (Commissioner), wreckhockey (World champ), AZacOfAllTrades (tag
// champ with wreckhockey), methridge, cussingmussel, spicychimis.
let db: Db;
beforeEach(() => {
  db = openDb(":memory:");
  migrate(db, { migrationsFolder: "./drizzle" });
  seedIfEmpty(db);
});

let n = 0;
const challenge = (o: Partial<NewChallenge> = {}): NewChallenge => ({
  discourseUrl: `https://discourse.example/t/challenge/${++n}`,
  postedAt: "2027-01-01T12:00:00Z",
  format: "singles",
  side0: ["methridge"],
  side1: ["cussingmussel"],
  createdBy: "methridge",
  ...o,
});
const report = (challengeId: number, o: Partial<NewMatch> = {}): NewMatch => ({
  challengeId, format: "singles", playedAt: "2027-01-05T15:00:00Z", result: "side0",
  side0: ["methridge"], side1: ["cussingmussel"], reportedBy: "methridge", now: "2027-01-05T20:00:00Z",
  ...o,
});
const accepted = (o: Partial<NewChallenge> = {}) => {
  const c = challenge(o);
  const id = createChallenge(db, c);
  respondToChallenge(db, { challengeId: id, by: c.side1[0]!, response: "accepted", now: "2027-01-02T12:00:00Z" });
  return id;
};
const err = (fn: () => unknown) => {
  try { fn(); } catch (e) { expect(e).toBeInstanceOf(RuleError); return (e as Error).message; }
  throw new Error("expected a RuleError");
};
const matchRow = (id: number) => db.select().from(matches).where(eq(matches.id, id)).get()!;

describe("challenges", () => {
  it("stores the Discourse URL and both sides", () => {
    const id = createChallenge(db, challenge());
    const row = db.select().from(challenges).where(eq(challenges.id, id)).get()!;
    expect(row).toMatchObject({ status: "open", forced: false });
    expect(row.discourseUrl).toMatch(/^https:\/\/discourse\.example\//);
  });

  it("requires a real post URL, a unique post, valid teams and a challenger who posted it", () => {
    expect(err(() => createChallenge(db, challenge({ discourseUrl: "not a url" })))).toMatch(/Discourse post/);
    const c = challenge();
    createChallenge(db, c);
    expect(err(() => createChallenge(db, c))).toMatch(/already a challenge/);
    expect(err(() => createChallenge(db, challenge({ side1: ["nobody"] })))).toMatch(/Unknown player/);
    expect(err(() => createChallenge(db, challenge({ side1: ["methridge"] })))).toMatch(/only appear once/);
    expect(err(() => createChallenge(db, challenge({ format: "tag" })))).toMatch(/2 player/);
    expect(err(() => createChallenge(db, challenge({ createdBy: "cussingmussel" })))).toMatch(/challenging side/);
    expect(err(() => createChallenge(db, challenge({ forced: true })))).toMatch(/deadline/);
  });

  it("only the challenged side can respond, and only once", () => {
    const id = createChallenge(db, challenge());
    expect(err(() => respondToChallenge(db, { challengeId: id, by: "methridge", response: "accepted", now: "2027-01-02T00:00:00Z" })))
      .toMatch(/challenged side/);
    respondToChallenge(db, { challengeId: id, by: "cussingmussel", response: "declined", now: "2027-01-02T00:00:00Z" });
    expect(db.select().from(challenges).where(eq(challenges.id, id)).get()?.status).toBe("declined");
    expect(err(() => respondToChallenge(db, { challengeId: id, by: "cussingmussel", response: "accepted", now: "2027-01-03T00:00:00Z" })))
      .toMatch(/already declined/);
  });
});

describe("reporting and confirming", () => {
  it("needs a challenge, an accepted one, and matching players, format and belt", () => {
    expect(err(() => reportMatch(db, { ...report(1), challengeId: undefined }))).toMatch(/No post, no points/);
    const open = createChallenge(db, challenge());
    expect(err(() => reportMatch(db, report(open)))).toMatch(/not accepted/);
    const ok = accepted();
    expect(err(() => reportMatch(db, report(ok, { side1: ["spicychimis"] })))).toMatch(/do not match the challenge/);
    expect(err(() => reportMatch(db, report(ok, { reportedBy: "spicychimis" })))).toMatch(/Only a player/);
  });

  it("records the reporter's confirmation and waits for the opponent", () => {
    const id = reportMatch(db, report(accepted()));
    expect(matchRow(id).confirmedAt).toBeNull();
    expect(err(() => confirmMatch(db, { matchId: id, by: "methridge", now: "2027-01-06T00:00:00Z" }))).toMatch(/already confirmed/);
    expect(err(() => confirmMatch(db, { matchId: id, by: "spicychimis", now: "2027-01-06T00:00:00Z" }))).toMatch(/Only a player/);
    confirmMatch(db, { matchId: id, by: "cussingmussel", now: "2027-01-06T08:00:00Z" });
    expect(matchRow(id).confirmedAt).toBe("2027-01-06T08:00:00Z");
  });

  it("marks the challenge played and does not allow a second result for it", () => {
    const c = accepted();
    reportMatch(db, report(c));
    expect(db.select().from(challenges).where(eq(challenges.id, c)).get()?.status).toBe("played");
    expect(err(() => reportMatch(db, report(c)))).toMatch(/not accepted/);
  });

  it("four-player matches need all four to confirm", () => {
    const sides = { side0: ["methridge", "spicychimis"], side1: ["cussingmussel", "strickfaden"] };
    const c = accepted({ format: "dual", ...sides });
    const id = reportMatch(db, report(c, { format: "dual", ...sides }));
    for (const u of ["spicychimis", "cussingmussel"]) {
      confirmMatch(db, { matchId: id, by: u, now: "2027-01-06T00:00:00Z" });
      expect(matchRow(id).confirmedAt).toBeNull();
    }
    confirmMatch(db, { matchId: id, by: "strickfaden", now: "2027-01-06T01:00:00Z" });
    expect(matchRow(id).confirmedAt).not.toBeNull();
  });

  it("title matches need a scorecard photo; tag belts need tag matches", () => {
    const c = accepted({ beltId: "open" });
    expect(err(() => reportMatch(db, report(c, { beltId: "open" })))).toMatch(/scorecard/);
    expect(() => reportMatch(db, report(c, { beltId: "open", scorecardPath: "cards/1.jpg" }))).not.toThrow();
    expect(err(() => reportMatch(db, report(c, { beltId: "tag_best_ball", scorecardPath: "x.jpg" })))).toMatch(/Tag belts/);
  });

  it("only the Commissioner can record a missed defense, and it needs no confirmation", () => {
    const missed: NewMatch = {
      format: "singles", beltId: "world", playedAt: "2027-02-01T00:00:00Z", result: "side1", forfeit: "missed_defense",
      side0: ["wreckhockey"], side1: ["methridge"], reportedBy: "strickfaden", now: "2027-02-01T00:00:00Z",
    };
    expect(err(() => reportMatch(db, { ...missed, reportedBy: "wreckhockey" }))).toMatch(/Commissioner/);
    const id = reportMatch(db, missed);
    expect(matchRow(id).confirmedAt).not.toBeNull();
    expect(db.select().from(auditLog).all().map((a) => a.action)).toContain("record_missed_defense");
  });
});

describe("Commissioner actions are audited", () => {
  const unconfirmed = () => reportMatch(db, report(accepted()));
  const log = () => db.select().from(auditLog).all();

  it("void: Commissioner only, needs a reason, and removes the match from standings", () => {
    const id = unconfirmed();
    confirmMatch(db, { matchId: id, by: "cussingmussel", now: "2027-01-06T00:00:00Z" });
    expect(err(() => voidMatch(db, { matchId: id, actor: "methridge", reason: "x", now: "2027-01-07T00:00:00Z" }))).toMatch(/Commissioner/);
    expect(err(() => voidMatch(db, { matchId: id, actor: "strickfaden", reason: " ", now: "2027-01-07T00:00:00Z" }))).toMatch(/reason/);
    expect(getStandings(db, { asOf: "2027-02-01T00:00:00Z" }).players.find((p) => p.username === "methridge")?.points).toBe(3);

    voidMatch(db, { matchId: id, actor: "strickfaden", reason: "wrong course", now: "2027-01-07T00:00:00Z" });
    expect(matchRow(id)).toMatchObject({ voidedBy: "strickfaden", voidReason: "wrong course" });
    expect(getStandings(db, { asOf: "2027-02-01T00:00:00Z" }).players.find((p) => p.username === "methridge")?.points ?? 0).toBe(0);
    expect(log()).toHaveLength(1);
    expect(log()[0]).toMatchObject({ action: "void_match", actor: "strickfaden", targetId: String(id) });
    expect(err(() => confirmMatch(db, { matchId: id, by: "cussingmussel", now: "2027-01-08T00:00:00Z" }))).toMatch(/already confirmed|voided/);
  });

  it("force-confirm: makes an unconfirmed match score", () => {
    const id = unconfirmed();
    const before = getStandings(db, { asOf: "2027-02-01T00:00:00Z" });
    expect(before.players.find((p) => p.username === "methridge")?.points ?? 0).toBe(0); // unconfirmed scores nothing
    expect(err(() => forceConfirmMatch(db, { matchId: id, actor: "cussingmussel", reason: "r", now: "2027-01-09T00:00:00Z" }))).toMatch(/Commissioner/);
    forceConfirmMatch(db, { matchId: id, actor: "strickfaden", reason: "opponent unresponsive", now: "2027-01-09T00:00:00Z" });
    expect(matchRow(id)).toMatchObject({ forceConfirmedBy: "strickfaden" });
    const s = getStandings(db, { asOf: "2027-02-01T00:00:00Z" });
    expect(s.players.find((p) => p.username === "methridge")?.points).toBe(3);
    expect(log().map((a) => a.action)).toEqual(["force_confirm_match"]);
    expect(err(() => forceConfirmMatch(db, { matchId: id, actor: "strickfaden", reason: "r", now: "2027-01-10T00:00:00Z" }))).toMatch(/already confirmed/);
  });

  it("edit: keeps before and after values in the log", () => {
    const id = unconfirmed();
    expect(err(() => editMatch(db, { matchId: id, actor: "strickfaden", reason: "r", changes: {}, now: "2027-01-09T00:00:00Z" }))).toMatch(/Nothing/);
    editMatch(db, { matchId: id, actor: "strickfaden", reason: "score typo", changes: { result: "side1", margin: "1 up" }, now: "2027-01-09T00:00:00Z" });
    expect(matchRow(id)).toMatchObject({ result: "side1", margin: "1 up" });
    const detail = JSON.parse(log()[0]!.detail!);
    expect(detail).toEqual({ reason: "score typo", before: { result: "side0", margin: null }, after: { result: "side1", margin: "1 up" } });
  });
});

describe("feeding the points engine", () => {
  const confirmed = (c: number, o: Partial<NewMatch> = {}) => {
    const id = reportMatch(db, report(c, o));
    confirmMatch(db, { matchId: id, by: (o.side1 ?? ["cussingmussel"])[0]!, now: "2027-01-06T00:00:00Z" });
    return id;
  };
  const asOf = "2027-03-01T00:00:00Z";
  const pts = (s: ReturnType<typeof getStandings>, u: string) => s.players.find((p) => p.username === u)?.points ?? 0;

  it("scores a confirmed match", () => {
    confirmed(accepted());
    const s = getStandings(db, { asOf });
    expect([pts(s, "methridge"), pts(s, "cussingmussel")]).toEqual([3, 1]);
  });

  it("a title win takes the belt from the seeded champion (Banana Republic: wreckhockey)", () => {
    const side = { side0: ["methridge"], side1: ["wreckhockey"] };
    const c = accepted({ beltId: "world", ...side });
    confirmed(c, { beltId: "world", scorecardPath: "cards/1.jpg", ...side });
    const s = getStandings(db, { asOf });
    expect(s.holders.world).toEqual(["methridge"]);
    expect(pts(s, "methridge")).toBe(3 + 3);
    expect(pts(s, "wreckhockey")).toBe(0); // lost the World belt: reset
    expect(s.warnings).toEqual([]);
  });

  it("recorded vacates and regions reach the engine", () => {
    db.update(players).set({ region: "northeast" }).where(eq(players.username, "methridge")).run();
    db.update(players).set({ region: "southwest" }).where(eq(players.username, "cussingmussel")).run();
    db.update(players).set({ region: "atlantis" }).where(eq(players.username, "spicychimis")).run();
    recordVacate(db, { belt: "world", players: ["wreckhockey"], actor: "strickfaden", at: "2027-01-03T00:00:00Z" });
    const input = loadEngineInput(db, { asOf });
    expect(input.vacates).toEqual([{ id: "1", at: "2027-01-03T00:00:00Z", belt: "world", players: ["wreckhockey"] }]);
    expect(input.players.find((p) => p.username === "spicychimis")?.region).toBeNull();
    confirmed(accepted());
    const s = getStandings(db, { asOf });
    expect(pts(s, "methridge")).toBe(3 + 1); // cross-region
    expect(s.holders.world).toBeUndefined();
  });

  it("leaves out matches with no challenge, but keeps Commissioner missed defenses", () => {
    db.insert(matches).values({
      format: "singles", playedAt: "2027-01-05T00:00:00Z", result: "side0", reportedBy: "methridge",
      reportedAt: "2027-01-05T00:00:00Z", confirmedAt: "2027-01-05T00:00:00Z",
    }).run();
    expect(loadEngineInput(db, { asOf }).matches).toHaveLength(0);
    reportMatch(db, {
      format: "singles", beltId: "world", playedAt: "2027-02-01T00:00:00Z", result: "side1", forfeit: "missed_defense",
      side0: ["wreckhockey"], side1: ["methridge"], reportedBy: "strickfaden", now: "2027-02-01T00:00:00Z",
    });
    const s = getStandings(db, { asOf });
    expect(s.holders.world).toEqual(["methridge"]);
    expect(pts(s, "methridge")).toBe(3 + 3);
  });

  it("stored rank snapshots drive the upset bonus", () => {
    saveRankSnapshot(db, { takenAt: "2027-01-04T00:00:00Z", ranks: { cussingmussel: 1, methridge: 12 } });
    saveRankSnapshot(db, { takenAt: "2027-01-04T00:00:00Z", ranks: { cussingmussel: 1, methridge: 12 } }); // idempotent
    confirmed(accepted()); // confirmed 2027-01-06: opponent rank 1, winner best rank 12 => 11 spots => +2
    const s = getStandings(db, { asOf });
    expect(pts(s, "methridge")).toBe(3 + 2);
    expect(loadEngineInput(db, { asOf }).rankSnapshots).toHaveLength(1);
    expect(toRankSnapshot(s).ranks).toMatchObject({ methridge: 1 });
  });
});
