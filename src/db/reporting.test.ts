import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { describe, expect, it } from "vitest";
import { openDb } from "./client";
import { useConfirmFlow } from "./testRules";
import { confirmMatch, createChallenge, reportMatch, respondToChallenge } from "./matches";
import { getChallengeToReport, getReportableChallenges, getUnsettledMatches } from "./reporting";
import { players } from "./schema";

function setup() {
  const db = openDb(":memory:");
  migrate(db, { migrationsFolder: "./drizzle" });
  for (const [u, d] of [["a", "Alpha"], ["b", "Bravo"], ["c", "Charlie"], ["persistentlyoverpar", "Commish"]] as const) {
    db.insert(players).values({ username: u, displayName: d }).run();
  }
  const mk = (url: string, side0: string[], side1: string[], accept = true) => {
    const id = createChallenge(db, {
      discourseUrl: url, postedAt: "2026-12-01T14:00:00Z", format: "singles",
      side0, side1, createdBy: side0[0]!,
    });
    if (accept) respondToChallenge(db, { challengeId: id, by: side1[0]!, response: "accepted", now: "2026-12-01T15:00:00Z" });
    return id;
  };
  return { db, mk };
}

describe("reportable challenges", () => {
  it("lists accepted challenges the viewer plays in, with display names", () => {
    const { db, mk } = setup();
    const ab = mk("https://x.test/1", ["a"], ["b"]);
    mk("https://x.test/2", ["b"], ["c"]);
    mk("https://x.test/3", ["a"], ["c"], false); // still open
    const mine = getReportableChallenges(db, "a", false);
    expect(mine.map((c) => c.id)).toEqual([ab]);
    expect(mine[0]?.side0[0]?.displayName).toBe("Alpha");
    expect(mine[0]?.side1[0]?.displayName).toBe("Bravo");
    expect(mine[0]?.beltName).toBeNull();
  });

  it("shows the Commissioner every accepted challenge", () => {
    const { db, mk } = setup();
    mk("https://x.test/1", ["a"], ["b"]);
    mk("https://x.test/2", ["b"], ["c"]);
    expect(getReportableChallenges(db, "persistentlyoverpar", true)).toHaveLength(2);
    expect(getReportableChallenges(db, "persistentlyoverpar", false)).toHaveLength(0);
  });

  it("stops offering a challenge once its match is reported", () => {
    const { db, mk } = setup();
    const id = mk("https://x.test/1", ["a"], ["b"]);
    expect(getChallengeToReport(db, id)?.id).toBe(id);
    reportMatch(db, {
      challengeId: id, format: "singles", playedAt: "2026-12-05T16:00:00Z", result: "side0",
      side0: ["a"], side1: ["b"], reportedBy: "a", now: "2026-12-05T20:00:00Z",
    });
    expect(getChallengeToReport(db, id)).toBeNull();
    expect(getReportableChallenges(db, "a", false)).toHaveLength(0);
    expect(getChallengeToReport(db, 999)).toBeNull();
  });
});

describe("unsettled matches", () => {
  useConfirmFlow();
  it("splits what needs the viewer from what waits on others, and drops confirmed ones", () => {
    const { db, mk } = setup();
    const id = mk("https://x.test/1", ["a"], ["b"]);
    const matchId = reportMatch(db, {
      challengeId: id, format: "singles", playedAt: "2026-12-05T16:00:00Z", result: "side1", margin: "2&1",
      side0: ["a"], side1: ["b"], reportedBy: "a", now: "2026-12-05T20:00:00Z",
    });

    const forB = getUnsettledMatches(db, "b");
    expect(forB.waitingOnOthers).toHaveLength(0);
    expect(forB.needMe).toHaveLength(1);
    expect(forB.needMe[0]).toMatchObject({ matchId, reportedByName: "Alpha", result: "side1", margin: "2&1" });
    expect(forB.needMe[0]?.side0[0]).toMatchObject({ username: "a", confirmed: true });
    expect(forB.needMe[0]?.side1[0]).toMatchObject({ username: "b", confirmed: false });

    const forA = getUnsettledMatches(db, "a");
    expect(forA.needMe).toHaveLength(0);
    expect(forA.waitingOnOthers).toHaveLength(1);
    expect(getUnsettledMatches(db, "c")).toEqual({ needMe: [], waitingOnOthers: [] });

    confirmMatch(db, { matchId, by: "b", now: "2026-12-06T10:00:00Z" });
    expect(getUnsettledMatches(db, "b").needMe).toHaveLength(0);
    expect(getUnsettledMatches(db, "a").waitingOnOthers).toHaveLength(0);
  });
});
