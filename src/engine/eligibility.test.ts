import { describe, expect, it } from "vitest";
import { rules } from "@/config/rules";
import {
  applyRoadQuota,
  canChallengeForBelt,
  mustDefendOnRoad,
  type TitleMatchRecord,
} from "./eligibility";

const home = { challengerRegion: "northeast" as const };
const road = { challengerRegion: "southwest" as const };

describe("road defense quota (1 of every 3)", () => {
  it("forces a road defense after two home defenses", () => {
    expect(mustDefendOnRoad([home, home], "northeast", rules)).toBe(true);
  });
  it("is satisfied when one of the last two was a road defense", () => {
    expect(mustDefendOnRoad([road, home], "northeast", rules)).toBe(false);
    expect(mustDefendOnRoad([home, road], "northeast", rules)).toBe(false);
  });
  it("does not force anything before two defenses exist", () => {
    expect(mustDefendOnRoad([home], "northeast", rules)).toBe(false);
    expect(mustDefendOnRoad([], "northeast", rules)).toBe(false);
  });
  it("only looks at the most recent defenses", () => {
    expect(mustDefendOnRoad([road, home, home], "northeast", rules)).toBe(true);
  });
  it("can be switched off or tightened by config", () => {
    const off = { roadDefense: { ...rules.roadDefense, enabled: false } };
    expect(mustDefendOnRoad([home, home], "northeast", off)).toBe(false);
    const two = { roadDefense: { enabled: true, minRoad: 2, perDefenses: 3 } };
    expect(mustDefendOnRoad([road, home], "northeast", two)).toBe(true);
  });
  it("treats an unknown challenger region as not a road defense", () => {
    expect(mustDefendOnRoad([{ challengerRegion: null }, home], "northeast", rules)).toBe(true);
  });

  const ne = { username: "ne1", region: "northeast" as const };
  const sw = { username: "sw1", region: "southwest" as const };
  const ce = { username: "ce1", region: "central" as const };

  it("swaps an in-region contender for the highest-ranked out-of-region player", () => {
    const pick = applyRoadQuota({
      champRegion: "northeast", contender: ne, rankedCandidates: [ne, sw, ce], history: [home, home], config: rules,
    });
    expect(pick).toEqual({ contender: sw, reason: "road_quota" });
  });
  it("keeps an out-of-region contender", () => {
    const pick = applyRoadQuota({
      champRegion: "northeast", contender: ce, rankedCandidates: [ne, sw, ce], history: [home, home], config: rules,
    });
    expect(pick).toEqual({ contender: ce, reason: "selected" });
  });
  it("keeps the contender when the quota is not yet binding", () => {
    const pick = applyRoadQuota({
      champRegion: "northeast", contender: ne, rankedCandidates: [ne, sw], history: [road, home], config: rules,
    });
    expect(pick.reason).toBe("selected");
  });
  it("reports when no out-of-region candidate exists", () => {
    const pick = applyRoadQuota({
      champRegion: "northeast", contender: ne, rankedCandidates: [ne], history: [home, home], config: rules,
    });
    expect(pick).toEqual({ contender: ne, reason: "road_quota_unmet_no_candidate" });
  });
});

describe("rematch rule", () => {
  const rec = (
    day: number, challengers: string[], defenders: string[],
    winner: TitleMatchRecord["winner"], belt: TitleMatchRecord["belt"] = "world",
  ): TitleMatchRecord => ({ belt, at: `2027-02-${String(day).padStart(2, "0")}T12:00:00Z`, challengers, defenders, winner });
  const check = (records: TitleMatchRecord[], who = ["x"], belt: TitleMatchRecord["belt"] = "world") =>
    canChallengeForBelt({ belt, challengers: who, records, config: rules });

  it("allows anyone with no title history", () => {
    expect(check([]).eligible).toBe(true);
  });
  it("blocks a player who lost the last title challenge", () => {
    const r = check([rec(1, ["x"], ["champ"], "defender")]);
    expect(r.eligible).toBe(false);
    expect(r.reason).toMatch(/champ/);
  });
  it("unblocks once another challenger has faced the winner", () => {
    expect(check([rec(1, ["x"], ["champ"], "defender"), rec(2, ["y"], ["champ"], "defender")]).eligible).toBe(true);
  });
  it("counts the other challenger even if they took the belt", () => {
    expect(check([rec(1, ["x"], ["champ"], "defender"), rec(2, ["y"], ["champ"], "challenger")]).eligible).toBe(true);
  });
  it("is not cleared by a match against someone else, or by the same player again", () => {
    expect(check([rec(1, ["x"], ["champ"], "defender"), rec(2, ["y"], ["other"], "defender")]).eligible).toBe(false);
    expect(check([rec(1, ["x"], ["champ"], "defender"), rec(2, ["x"], ["champ"], "defender")]).eligible).toBe(false);
  });
  it("is per belt", () => {
    expect(check([rec(1, ["x"], ["champ"], "defender", "secondary")], ["x"], "world").eligible).toBe(true);
  });
  it("does not block after a win or a halved match", () => {
    expect(check([rec(1, ["x"], ["champ"], "challenger")]).eligible).toBe(true);
    expect(check([rec(1, ["x"], ["champ"], "halved")]).eligible).toBe(true);
  });
  it("only the most recent challenge matters", () => {
    expect(check([rec(1, ["x"], ["champ"], "defender"), rec(2, ["x"], ["champ2"], "challenger")]).eligible).toBe(true);
  });
  it("works for tag teams and can be switched off", () => {
    const team = ["x", "z"];
    expect(check([rec(1, ["z", "x"], ["a", "b"], "defender")], team).eligible).toBe(false);
    const off = canChallengeForBelt({
      belt: "world", challengers: ["x"], records: [rec(1, ["x"], ["champ"], "defender")],
      config: { rematchRule: { enabled: false } },
    });
    expect(off.eligible).toBe(true);
  });
});
