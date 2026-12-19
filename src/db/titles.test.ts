import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { describe, expect, it } from "vitest";
import { openDb } from "./client";
import { useConfirmFlow } from "./testRules";
import { confirmMatch, createChallenge, reportMatch, respondToChallenge, voidMatch } from "./matches";
import { getBoard } from "./queries";
import { seedIfEmpty } from "./seedLib";

function setup() {
  const db = openDb(":memory:");
  migrate(db, { migrationsFolder: "./drizzle" });
  seedIfEmpty(db);
  let n = 0;
  /** Plays and fully confirms a World title match. `winner` is "champ" or "challenger". */
  const playWorld = (champ: string, challenger: string, winner: "champ" | "challenger", day: string) => {
    n += 1;
    const id = createChallenge(db, {
      discourseUrl: `https://board.test/t/${n}`, postedAt: "2026-12-01T12:00:00Z", format: "singles",
      beltId: "world", side0: [challenger], side1: [champ], createdBy: challenger,
    });
    respondToChallenge(db, { challengeId: id, by: champ, response: "accepted", now: "2026-12-01T13:00:00Z" });
    const matchId = reportMatch(db, {
      challengeId: id, format: "singles", beltId: "world", scorecardPath: "x.png",
      playedAt: `${day}T16:00:00.000Z`, result: winner === "champ" ? "side1" : "side0",
      side0: [challenger], side1: [champ], reportedBy: challenger, now: `${day}T20:00:00Z`,
    });
    confirmMatch(db, { matchId, by: champ, now: `${day}T21:00:00Z` });
    return matchId;
  };
  const world = (now: string) => getBoard(db, new Date(now)).find((c) => c.beltId === "world")!;
  return { db, playWorld, world };
}

describe("title transfers on the belt board", () => {
  useConfirmFlow();
  it("moves the belt when the challenger wins and resets the days held", () => {
    const { playWorld, world } = setup();
    expect(world("2026-12-20T00:00:00Z").holders.map((h) => h.username)).toEqual(["wreckhockey"]);
    playWorld("wreckhockey", "methridge", "challenger", "2026-12-10");
    const w = world("2026-12-20T00:00:00Z");
    expect(w.holders.map((h) => h.username)).toEqual(["methridge"]);
    expect(w.heldSince).toBe("2026-12-10T16:00:00.000Z");
    expect(w.daysHeld).toBe(9);
    expect(w.defenses).toBe(0);
  });

  it("counts a successful defense and moves the next deadline to 30 days after it", () => {
    const { playWorld, world } = setup();
    playWorld("wreckhockey", "methridge", "champ", "2026-12-10");
    const w = world("2026-12-20T00:00:00Z");
    expect(w.holders.map((h) => h.username)).toEqual(["wreckhockey"]);
    expect(w.defenses).toBe(1);
    expect(w.defenseDueAt).toBe("2027-01-09T16:00:00.000Z");
    // The reign itself still began at the start, so days held keep counting.
    expect(w.heldSince).toBe("2026-11-30T04:59:00Z");
  });

  it("leaves the belt alone while a result is unconfirmed, and undoes it when voided", () => {
    const { db, playWorld, world } = setup();
    const id = createChallenge(db, {
      discourseUrl: "https://board.test/t/pending", postedAt: "2026-12-01T12:00:00Z", format: "singles",
      beltId: "world", side0: ["methridge"], side1: ["wreckhockey"], createdBy: "methridge",
    });
    respondToChallenge(db, { challengeId: id, by: "wreckhockey", response: "accepted", now: "2026-12-01T13:00:00Z" });
    reportMatch(db, {
      challengeId: id, format: "singles", beltId: "world", scorecardPath: "x.png",
      playedAt: "2026-12-10T16:00:00.000Z", result: "side0",
      side0: ["methridge"], side1: ["wreckhockey"], reportedBy: "methridge", now: "2026-12-10T20:00:00Z",
    });
    expect(world("2026-12-20T00:00:00Z").holders.map((h) => h.username)).toEqual(["wreckhockey"]);

    const won = playWorld("wreckhockey", "AZacOfAllTrades", "challenger", "2026-12-12");
    expect(world("2026-12-20T00:00:00Z").holders.map((h) => h.username)).toEqual(["AZacOfAllTrades"]);
    voidMatch(db, { matchId: won, actor: "persistentlyoverpar", reason: "wrong players", now: "2026-12-13T00:00:00Z" });
    expect(world("2026-12-20T00:00:00Z").holders.map((h) => h.username)).toEqual(["wreckhockey"]);
  });

  it("is time-travel safe: asking for an earlier date shows the earlier champion", () => {
    const { playWorld, world } = setup();
    playWorld("wreckhockey", "methridge", "challenger", "2026-12-10");
    expect(world("2026-12-05T00:00:00Z").holders.map((h) => h.username)).toEqual(["wreckhockey"]);
  });
});
