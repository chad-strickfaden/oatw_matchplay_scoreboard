import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { beforeEach, describe, expect, it } from "vitest";
import { draftRules } from "@/config/rules";
import { toRankSnapshot } from "@/engine/points";
import { openDb, type Db } from "./client";
import { getStandings, loadEngineInput, saveRankSnapshot } from "./engineData";
import {
  confirmMatch, createChallenge, disputeMatch, editMatch, ruleOnDispute, forceConfirmMatch, recordVacate, reportMatch,
  recordMissedDefense, respondToChallenge, RuleError, setPlayerProfile, vacateBelt, voidMatch, withdrawChallenge, type NewChallenge, type NewMatch,
} from "./matches";
import { seedIfEmpty } from "./seedLib";
import { useConfirmFlow } from "./testRules";
import { auditLog, challenges, matches, players } from "./schema";

// Seeded players: persistentlyoverpar (Commissioner), wreckhockey (World champ), AZacOfAllTrades (tag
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
  useConfirmFlow();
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
    const sides = { side0: ["methridge", "spicychimis"], side1: ["cussingmussel", "persistentlyoverpar"] };
    const c = accepted({ format: "dual", ...sides });
    const id = reportMatch(db, report(c, { format: "dual", ...sides }));
    for (const u of ["spicychimis", "cussingmussel"]) {
      confirmMatch(db, { matchId: id, by: u, now: "2027-01-06T00:00:00Z" });
      expect(matchRow(id).confirmedAt).toBeNull();
    }
    confirmMatch(db, { matchId: id, by: "persistentlyoverpar", now: "2027-01-06T01:00:00Z" });
    expect(matchRow(id).confirmedAt).not.toBeNull();
  });

  it("title matches need a scorecard photo; tag belts need tag matches", () => {
    const side = { side0: ["methridge"], side1: ["wreckhockey"] };
    const c = accepted({ beltId: "world", ...side });
    expect(err(() => reportMatch(db, report(c, { beltId: "world", ...side })))).toMatch(/scorecard/);
    expect(() => reportMatch(db, report(c, { beltId: "world", scorecardPath: "cards/1.jpg", ...side }))).not.toThrow();
    expect(err(() => reportMatch(db, report(c, { beltId: "tag", scorecardPath: "x.jpg" })))).toMatch(/Tag belts/);
  });

  it("only the Commissioner can record a missed defense, and it needs no confirmation", () => {
    const missed: NewMatch = {
      format: "singles", beltId: "world", playedAt: "2027-02-01T00:00:00Z", result: "side1", forfeit: "missed_defense",
      side0: ["wreckhockey"], side1: ["methridge"], reportedBy: "persistentlyoverpar", now: "2027-02-01T00:00:00Z",
    };
    expect(err(() => reportMatch(db, { ...missed, reportedBy: "wreckhockey" }))).toMatch(/Commissioner/);
    const id = reportMatch(db, missed);
    expect(matchRow(id).confirmedAt).not.toBeNull();
    expect(db.select().from(auditLog).all().map((a) => a.action)).toContain("record_missed_defense");
  });
});

describe("Commissioner actions are audited", () => {
  useConfirmFlow();
  const unconfirmed = () => reportMatch(db, report(accepted()));
  const log = () => db.select().from(auditLog).all();

  it("void: Commissioner only, needs a reason, and removes the match from standings", () => {
    const id = unconfirmed();
    confirmMatch(db, { matchId: id, by: "cussingmussel", now: "2027-01-06T00:00:00Z" });
    expect(err(() => voidMatch(db, { matchId: id, actor: "methridge", reason: "x", now: "2027-01-07T00:00:00Z" }))).toMatch(/Commissioner/);
    expect(err(() => voidMatch(db, { matchId: id, actor: "persistentlyoverpar", reason: " ", now: "2027-01-07T00:00:00Z" }))).toMatch(/reason/);
    expect(getStandings(db, { asOf: "2027-02-01T00:00:00Z" }).players.find((p) => p.username === "methridge")?.points).toBe(2);

    voidMatch(db, { matchId: id, actor: "persistentlyoverpar", reason: "wrong course", now: "2027-01-07T00:00:00Z" });
    expect(matchRow(id)).toMatchObject({ voidedBy: "persistentlyoverpar", voidReason: "wrong course" });
    expect(getStandings(db, { asOf: "2027-02-01T00:00:00Z" }).players.find((p) => p.username === "methridge")?.points ?? 0).toBe(0);
    expect(log()).toHaveLength(1);
    expect(log()[0]).toMatchObject({ action: "void_match", actor: "persistentlyoverpar", targetId: String(id) });
    expect(err(() => confirmMatch(db, { matchId: id, by: "cussingmussel", now: "2027-01-08T00:00:00Z" }))).toMatch(/already confirmed|voided/);
  });

  it("force-confirm: makes an unconfirmed match score", () => {
    const id = unconfirmed();
    const before = getStandings(db, { asOf: "2027-02-01T00:00:00Z" });
    expect(before.players.find((p) => p.username === "methridge")?.points ?? 0).toBe(0); // unconfirmed scores nothing
    expect(err(() => forceConfirmMatch(db, { matchId: id, actor: "cussingmussel", reason: "r", now: "2027-01-09T00:00:00Z" }))).toMatch(/Commissioner/);
    forceConfirmMatch(db, { matchId: id, actor: "persistentlyoverpar", reason: "opponent unresponsive", now: "2027-01-09T00:00:00Z" });
    expect(matchRow(id)).toMatchObject({ forceConfirmedBy: "persistentlyoverpar" });
    const s = getStandings(db, { asOf: "2027-02-01T00:00:00Z" });
    expect(s.players.find((p) => p.username === "methridge")?.points).toBe(2);
    expect(log().map((a) => a.action)).toEqual(["force_confirm_match"]);
    expect(err(() => forceConfirmMatch(db, { matchId: id, actor: "persistentlyoverpar", reason: "r", now: "2027-01-10T00:00:00Z" }))).toMatch(/already confirmed/);
  });

  it("edit: keeps before and after values in the log", () => {
    const id = unconfirmed();
    expect(err(() => editMatch(db, { matchId: id, actor: "persistentlyoverpar", reason: "r", changes: {}, now: "2027-01-09T00:00:00Z" }))).toMatch(/Nothing/);
    editMatch(db, { matchId: id, actor: "persistentlyoverpar", reason: "score typo", changes: { result: "side1", margin: "1 up" }, now: "2027-01-09T00:00:00Z" });
    expect(matchRow(id)).toMatchObject({ result: "side1", margin: "1 up" });
    const detail = JSON.parse(log()[0]!.detail!);
    expect(detail).toEqual({ reason: "score typo", before: { result: "side0", margin: null }, after: { result: "side1", margin: "1 up" } });
  });
});

describe("feeding the points engine", () => {
  // Scored under the pre-poll draft rules, which exercise bonuses, resets and missed-defense points.
  const confirmed = (c: number, o: Partial<NewMatch> = {}) => {
    const id = reportMatch(db, report(c, o));
    confirmMatch(db, { matchId: id, by: (o.side1 ?? ["cussingmussel"])[0]!, now: "2027-01-06T00:00:00Z" });
    return id;
  };
  const asOf = "2027-03-01T00:00:00Z";
  const pts = (s: ReturnType<typeof getStandings>, u: string) => s.players.find((p) => p.username === u)?.points ?? 0;

  it("scores a confirmed match", () => {
    confirmed(accepted());
    const s = getStandings(db, { asOf, config: draftRules });
    expect([pts(s, "methridge"), pts(s, "cussingmussel")]).toEqual([3, 1]);
  });

  it("a title win takes the belt from the seeded champion (Banana Republic: wreckhockey)", () => {
    const side = { side0: ["methridge"], side1: ["wreckhockey"] };
    const c = accepted({ beltId: "world", ...side });
    confirmed(c, { beltId: "world", scorecardPath: "cards/1.jpg", ...side });
    const s = getStandings(db, { asOf, config: draftRules });
    expect(s.holders.world).toEqual(["methridge"]);
    expect(pts(s, "methridge")).toBe(3 + 3);
    expect(pts(s, "wreckhockey")).toBe(0); // lost the World belt: reset
    expect(s.warnings).toEqual([]);
  });

  it("recorded vacates and regions reach the engine", () => {
    db.update(players).set({ region: "northeast" }).where(eq(players.username, "methridge")).run();
    db.update(players).set({ region: "southwest" }).where(eq(players.username, "cussingmussel")).run();
    db.update(players).set({ region: "atlantis" }).where(eq(players.username, "spicychimis")).run();
    recordVacate(db, { belt: "world", players: ["wreckhockey"], actor: "persistentlyoverpar", at: "2027-01-03T00:00:00Z" });
    const input = loadEngineInput(db, { asOf });
    expect(input.vacates).toEqual([{ id: "1", at: "2027-01-03T00:00:00Z", belt: "world", players: ["wreckhockey"] }]);
    expect(input.players.find((p) => p.username === "spicychimis")?.region).toBeNull();
    confirmed(accepted());
    const s = getStandings(db, { asOf, config: draftRules });
    expect(pts(s, "methridge")).toBe(3 + 1); // cross-region
    expect(s.holders.world).toBeUndefined();
  });

  it("leaves out matches with no challenge, but keeps Commissioner missed defenses", () => {
    db.insert(matches).values({
      format: "singles", playedAt: "2027-01-05T00:00:00Z", result: "side0", reportedBy: "methridge",
      reportedAt: "2027-01-05T00:00:00Z", confirmedAt: "2027-01-05T00:00:00Z",
    }).run();
    expect(loadEngineInput(db, { asOf, config: draftRules }).matches).toHaveLength(0);
    reportMatch(db, {
      format: "singles", beltId: "world", playedAt: "2027-02-01T00:00:00Z", result: "side1", forfeit: "missed_defense",
      side0: ["wreckhockey"], side1: ["methridge"], reportedBy: "persistentlyoverpar", now: "2027-02-01T00:00:00Z",
    });
    const s = getStandings(db, { asOf, config: draftRules });
    expect(s.holders.world).toEqual(["methridge"]);
    expect(pts(s, "methridge")).toBe(3 + 3);
  });

  it("stored rank snapshots drive the upset bonus", () => {
    saveRankSnapshot(db, { takenAt: "2027-01-04T00:00:00Z", ranks: { cussingmussel: 1, methridge: 12 } });
    saveRankSnapshot(db, { takenAt: "2027-01-04T00:00:00Z", ranks: { cussingmussel: 1, methridge: 12 } }); // idempotent
    confirmed(accepted()); // confirmed 2027-01-06: opponent rank 1, winner best rank 12 => 11 spots => +2
    const s = getStandings(db, { asOf, config: draftRules });
    expect(pts(s, "methridge")).toBe(3 + 2);
    expect(loadEngineInput(db, { asOf }).rankSnapshots).toHaveLength(1);
    expect(toRankSnapshot(s).ranks).toMatchObject({ methridge: 1 });
  });
});

describe("title challenge rules", () => {
  const NOW = "2027-01-01T12:00:00Z";
  const title = (o: Partial<NewChallenge> = {}) =>
    challenge({ beltId: "world", side1: ["wreckhockey"], now: NOW, ...o });

  it("a title challenge must go to the holder; a vacant belt can be challenged by anyone", () => {
    expect(err(() => createChallenge(db, title({ side1: ["cussingmussel"] })))).toMatch(/held by @wreckhockey/);
    expect(createChallenge(db, title())).toBeGreaterThan(0);
    expect(err(() => createChallenge(db, challenge({ beltId: "secondary", now: NOW })))).toMatch(/not in play/);
    vacateBelt(db, { belt: "world", actor: "persistentlyoverpar", now: NOW });
    expect(createChallenge(db, challenge({ beltId: "world", now: "2027-01-02T12:00:00Z" }))).toBeGreaterThan(0);
  });

  it("matches belts to formats", () => {
    expect(err(() => createChallenge(db, challenge({ beltId: "tag", now: NOW })))).toMatch(/tag matches/);
    expect(err(() => createChallenge(db, challenge({
      beltId: "tag", format: "tag", now: NOW,
      side0: ["methridge", "cussingmussel"], side1: ["spicychimis", "persistentlyoverpar"],
    })))).toMatch(/held by @AZacOfAllTrades and @wreckhockey/);
    expect(err(() => createChallenge(db, challenge({ beltId: "world", format: "dual", now: NOW, side0: ["methridge", "cussingmussel"], side1: ["wreckhockey", "AZacOfAllTrades"] }))))
      .toMatch(/singles/);
  });

  it("applies the rematch rule using confirmed title matches", () => {
    const loseTo = (challenger: string, day: string) => {
      const id = createChallenge(db, title({ side0: [challenger], createdBy: challenger, now: `${day}T01:00:00Z` }));
      respondToChallenge(db, { challengeId: id, by: "wreckhockey", response: "accepted", now: `${day}T02:00:00Z` });
      const m = reportMatch(db, report(id, {
        format: "singles", beltId: "world", scorecardPath: "x.png", side0: [challenger], side1: ["wreckhockey"],
        result: "side1", reportedBy: challenger, playedAt: `${day}T16:00:00Z`, now: `${day}T20:00:00Z`,
      }));
      confirmMatch(db, { matchId: m, by: "wreckhockey", now: `${day}T21:00:00Z` });
    };
    loseTo("methridge", "2027-01-05");
    const again = () => createChallenge(db, title({ now: "2027-01-10T12:00:00Z" }));
    expect(err(again)).toMatch(/another challenger must face them first/);
    loseTo("cussingmussel", "2027-01-08");
    expect(again()).toBeGreaterThan(0);
  });
});

describe("post right away, then dispute", () => {
  const NOW = "2027-01-05T20:00:00Z";
  const quick = (o: Partial<NewMatch> = {}): NewMatch => ({
    format: "singles", playedAt: "2027-01-05T16:00:00Z", result: "side0",
    side0: ["methridge"], side1: ["cussingmussel"], reportedBy: "methridge", now: NOW, ...o,
  });
  const pts = (u: string) => getStandings(db, { asOf: "2027-02-01T00:00:00Z" }).players.find((p) => p.username === u)?.points ?? 0;

  it("a match with no challenge counts as soon as it is reported", () => {
    const id = reportMatch(db, quick());
    expect(matchRow(id)).toMatchObject({ challengeId: null, confirmedAt: NOW });
    expect(pts("methridge")).toBe(2);
  });

  it("a title match with no challenge moves the belt, needs a scorecard and must involve the holder", () => {
    const title = { beltId: "world" as const, side1: ["wreckhockey"] };
    expect(err(() => reportMatch(db, quick(title)))).toMatch(/scorecard/);
    expect(err(() => reportMatch(db, quick({ beltId: "world", scorecardPath: "c.jpg" })))).toMatch(/held by @wreckhockey/);
    reportMatch(db, quick({ ...title, scorecardPath: "c.jpg" }));
    expect(getStandings(db, { asOf: "2027-02-01T00:00:00Z" }).holders.world).toEqual(["methridge"]);
  });

  it("stores the tag format and rejects it on a singles match", () => {
    const sides = { format: "tag" as const, side0: ["methridge", "spicychimis"], side1: ["cussingmussel", "persistentlyoverpar"] };
    expect(matchRow(reportMatch(db, quick({ ...sides, tagFormat: "alt_shot" }))).tagFormat).toBe("alt_shot");
    expect(err(() => reportMatch(db, quick({ tagFormat: "best_ball" })))).toMatch(/Only a tag match/);
  });

  it("the other player can dispute for 7 days; the result keeps counting until the ruling", () => {
    const id = reportMatch(db, quick());
    const dispute = (by: string, now: string, reason = "I won 2&1") => disputeMatch(db, { matchId: id, by, reason, now });
    expect(err(() => dispute("methridge", "2027-01-06T00:00:00Z"))).toMatch(/You reported/);
    expect(err(() => dispute("spicychimis", "2027-01-06T00:00:00Z"))).toMatch(/player in the match/);
    expect(err(() => dispute("cussingmussel", "2027-01-06T00:00:00Z", " "))).toMatch(/what is wrong/);
    expect(err(() => dispute("cussingmussel", "2027-01-12T20:00:01Z"))).toMatch(/7 days to dispute this result are over/);
    dispute("cussingmussel", "2027-01-12T20:00:00Z");
    expect(matchRow(id)).toMatchObject({ disputedBy: "cussingmussel", disputeReason: "I won 2&1", disputeRuling: null });
    expect(pts("methridge")).toBe(2);
    expect(err(() => dispute("cussingmussel", "2027-01-12T21:00:00Z"))).toMatch(/already disputed/);
  });

  it("the Commissioner rules: the result stands, or the match is voided", () => {
    const rule = (matchId: number, ruling: "stands" | "void", actor = "persistentlyoverpar") =>
      ruleOnDispute(db, { matchId, actor, ruling, reason: "checked the card", now: "2027-01-08T00:00:00Z" });
    const a = reportMatch(db, quick());
    expect(err(() => rule(a, "stands"))).toMatch(/not disputed/);
    disputeMatch(db, { matchId: a, by: "cussingmussel", reason: "wrong", now: "2027-01-06T00:00:00Z" });
    expect(err(() => rule(a, "stands", "cussingmussel"))).toMatch(/Commissioner/);
    rule(a, "stands");
    expect(matchRow(a)).toMatchObject({ disputeRuling: "stands", voidedAt: null });
    expect(pts("methridge")).toBe(2);
    expect(err(() => rule(a, "void"))).toMatch(/already has a ruling/);

    const b = reportMatch(db, quick({ side1: ["spicychimis"] }));
    disputeMatch(db, { matchId: b, by: "spicychimis", reason: "never played", now: "2027-01-06T00:00:00Z" });
    rule(b, "void");
    expect(matchRow(b)).toMatchObject({ disputeRuling: "void", voidedBy: "persistentlyoverpar" });
    expect(pts("methridge")).toBe(2);
    expect(db.select().from(auditLog).all().map((x) => x.action)).toEqual(["rule_on_dispute", "rule_on_dispute"]);
  });
});

describe("declining rule (top 10 can't decline)", () => {
  it("a ranked top-10 player must accept; an unranked player may still decline", () => {
    const m = reportMatch(db, report(accepted()));
    confirmMatch(db, { matchId: m, by: "cussingmussel", now: "2027-01-06T00:00:00Z" });
    const now = "2027-01-10T12:00:00Z";
    const ranked = createChallenge(db, challenge({ side0: ["spicychimis"], side1: ["methridge"], createdBy: "spicychimis" }));
    expect(err(() => respondToChallenge(db, { challengeId: ranked, by: "methridge", response: "declined", now }))).toMatch(/top 10 can't decline/);
    respondToChallenge(db, { challengeId: ranked, by: "methridge", response: "accepted", now });
    const unranked = createChallenge(db, challenge({ side0: ["methridge"], side1: ["persistentlyoverpar"] }));
    expect(() => respondToChallenge(db, { challengeId: unranked, by: "persistentlyoverpar", response: "declined", now })).not.toThrow();
  });
});

describe("ducking limit and withdrawing", () => {
  const decline = (day: string) => {
    const id = createChallenge(db, challenge({ side0: ["methridge"], side1: ["cussingmussel"] }));
    respondToChallenge(db, { challengeId: id, by: "cussingmussel", response: "declined", now: `${day}T12:00:00Z` });
    return id;
  };

  it("a player who declined 3 in 30 days must accept the next", () => {
    decline("2027-02-01"); decline("2027-02-05"); decline("2027-02-10");
    const next = createChallenge(db, challenge());
    expect(err(() => respondToChallenge(db, { challengeId: next, by: "cussingmussel", response: "declined", now: "2027-02-15T12:00:00Z" })))
      .toMatch(/have to accept/);
    respondToChallenge(db, { challengeId: next, by: "cussingmussel", response: "accepted", now: "2027-02-15T12:00:00Z" });
  });

  it("old declines fall out of the window", () => {
    decline("2027-02-01"); decline("2027-02-05"); decline("2027-02-10");
    const next = createChallenge(db, challenge());
    respondToChallenge(db, { challengeId: next, by: "cussingmussel", response: "declined", now: "2027-03-12T12:00:00Z" });
  });

  it("only the challenger (or Commissioner) can withdraw an unanswered challenge", () => {
    const id = createChallenge(db, challenge());
    expect(err(() => withdrawChallenge(db, { challengeId: id, by: "cussingmussel", now: "2027-01-02T00:00:00Z" })))
      .toMatch(/challenging side/);
    withdrawChallenge(db, { challengeId: id, by: "methridge", now: "2027-01-02T00:00:00Z" });
    expect(db.select().from(challenges).where(eq(challenges.id, id)).get()?.status).toBe("withdrawn");
    expect(err(() => withdrawChallenge(db, { challengeId: id, by: "methridge", now: "2027-01-03T00:00:00Z" })))
      .toMatch(/already withdrawn/);
  });
});

describe("Commissioner tools", () => {
  const NOW = "2027-01-10T12:00:00Z";
  const auditRows = () => db.select().from(auditLog).all();

  it("edits and force-confirms need a reason", () => {
    const id = createChallenge(db, challenge());
    respondToChallenge(db, { challengeId: id, by: "cussingmussel", response: "accepted", now: "2027-01-02T00:00:00Z" });
    const m = reportMatch(db, report(id));
    expect(err(() => forceConfirmMatch(db, { matchId: m, actor: "persistentlyoverpar", reason: " ", now: NOW }))).toMatch(/reason/);
    expect(err(() => editMatch(db, { matchId: m, actor: "persistentlyoverpar", reason: "", changes: { margin: "1 up" }, now: NOW }))).toMatch(/reason/);
  });

  it("sets a player's name and region, logs before and after, and skips no-ops", () => {
    const get = () => db.select().from(players).where(eq(players.username, "methridge")).get()!;
    expect(err(() => setPlayerProfile(db, { username: "methridge", region: "central", actor: "methridge", now: NOW }))).toMatch(/Commissioner/);
    setPlayerProfile(db, { username: "methridge", displayName: " The Meth ", region: "central", actor: "persistentlyoverpar", now: NOW });
    expect(get()).toMatchObject({ displayName: "The Meth", region: "central" });
    const before = auditRows().length;
    setPlayerProfile(db, { username: "methridge", displayName: "The Meth", region: "central", actor: "persistentlyoverpar", now: NOW });
    expect(auditRows()).toHaveLength(before); // nothing changed, nothing logged
    expect(JSON.parse(auditRows().at(-1)!.detail!)).toEqual({ before: { displayName: "methridge", region: null }, after: { displayName: "The Meth", region: "central" } });
    expect(err(() => setPlayerProfile(db, { username: "methridge", region: "mars", actor: "persistentlyoverpar", now: NOW }))).toMatch(/region/);
    expect(err(() => setPlayerProfile(db, { username: "methridge", displayName: "  ", actor: "persistentlyoverpar", now: NOW }))).toMatch(/display name/);
    expect(err(() => setPlayerProfile(db, { username: "ghost", region: "central", actor: "persistentlyoverpar", now: NOW }))).toMatch(/Unknown player/);
    setPlayerProfile(db, { username: "methridge", region: null, actor: "persistentlyoverpar", now: NOW });
    expect(get().region).toBeNull();
  });

  it("a missed World defense gives the belt to the contender and resets the champ", () => {
    expect(err(() => recordMissedDefense(db, { belt: "world", contender: "wreckhockey", playedAt: NOW, actor: "persistentlyoverpar", now: NOW }))).toMatch(/can't be the champ/);
    expect(err(() => recordMissedDefense(db, { belt: "secondary", contender: "methridge", playedAt: NOW, actor: "persistentlyoverpar", now: NOW }))).toMatch(/vacant/);
    expect(err(() => recordMissedDefense(db, { belt: "world", contender: "methridge", playedAt: NOW, actor: "methridge", now: NOW }))).toMatch(/Commissioner/);
    recordMissedDefense(db, { belt: "world", contender: "methridge", playedAt: NOW, actor: "persistentlyoverpar", now: NOW });
    const s = getStandings(db, { asOf: "2027-01-11T00:00:00Z" });
    expect(s.holders.world).toEqual(["methridge"]);
    expect(s.players.find((p) => p.username === "wreckhockey")?.points).toBe(0);
    expect(auditRows().some((a) => a.action === "record_missed_defense")).toBe(true);
  });

  it("vacating uses the actual holders and leaves the belt vacant", () => {
    expect(err(() => vacateBelt(db, { belt: "secondary", actor: "persistentlyoverpar", now: NOW }))).toMatch(/already vacant/);
    vacateBelt(db, { belt: "tag", reason: "retired", actor: "persistentlyoverpar", now: NOW });
    const s = getStandings(db, { asOf: "2027-01-11T00:00:00Z" });
    expect(s.holders.tag).toBeUndefined();
    const a = auditRows().at(-1)!;
    expect(a.action).toBe("record_vacate");
    expect(JSON.parse(a.detail!).players.sort()).toEqual(["AZacOfAllTrades", "wreckhockey"]);
  });
});
