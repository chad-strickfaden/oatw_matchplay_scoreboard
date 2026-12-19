import { describe, expect, it } from "vitest";
import { draftRules as rules, type RulesConfig } from "@/config/rules";
import { computeStandings } from "@/engine/points";
import type { EngineMatch, PlayerInfo } from "@/engine/types";
import { buildRankingsView, countingNote, formatPoints } from "./rankings";

const DAY = 86_400_000;
const T0 = Date.UTC(2027, 0, 1, 12);
const at = (d: number) => new Date(T0 + d * DAY).toISOString();
const m = (id: string, day: number, a: string, b: string, res: "side0" | "side1" | "halved" = "side0", x: Partial<EngineMatch> = {}): EngineMatch => ({
  id, playedAt: at(day), confirmedAt: at(day), format: "singles", sides: [[a], [b]], result: res, ...x,
});
const players: PlayerInfo[] = [
  { username: "a", region: "northeast" }, { username: "b", region: "southwest" },
  { username: "c", region: "northeast" }, { username: "d", region: null },
];
const names = new Map([["a", "Aaron"], ["b", "Bea"], ["c", "Cal"], ["d", "Dee"]]);

function view(matches: EngineMatch[], o: { config?: RulesConfig; region?: string | null; asOf?: number; players?: PlayerInfo[] } = {}) {
  const config = o.config ?? rules;
  const standings = computeStandings({ config, asOf: at(o.asOf ?? 30), players: o.players ?? players, matches });
  return buildRankingsView({ standings, displayNames: names, config, regionParam: o.region });
}

// a beats b, a beats c, c beats d => a 6+1+1(cross-region with b) ... see assertions
const history = [m("1", 1, "a", "b"), m("2", 2, "c", "d"), m("3", 3, "a", "c")];

describe("buildRankingsView", () => {
  it("lists ranked players best first with display names, records and points", () => {
    const v = view(history);
    expect(v.ranked.map((r) => r.username)).toEqual(["a", "c", "b", "d"]);
    expect(v.ranked.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    const a = v.ranked[0]!;
    expect(a).toMatchObject({ displayName: "Aaron", record: "2-0-0", regionLabel: "Northeast", matches: 2 });
    expect(a.points).toBe(3 + 1 + 3); // two wins, plus cross-region +1 for the match with b
  });

  it("highlights ranks 2 to 10 as Secondary-eligible, and follows the config", () => {
    const v = view(history);
    expect(v.ranked.map((r) => r.secondaryEligible)).toEqual([false, true, true, true]);
    const tight = { ...rules, secondaryEligibleRanks: { from: 3, to: 3 } };
    expect(view(history, { config: tight }).ranked.map((r) => r.secondaryEligible)).toEqual([false, false, true, false]);
    expect(v.secondaryNote).toBe("Ranks 2 to 10 are eligible for the Secondary belt.");
  });

  it("filters by region but keeps league-wide ranks and highlights", () => {
    const v = view(history, { region: "northeast" });
    expect(v.region).toBe("northeast");
    expect(v.ranked.map((r) => [r.username, r.rank, r.secondaryEligible])).toEqual([["a", 1, false], ["c", 2, true]]);
    expect(view(history, { region: "southwest" }).ranked.map((r) => r.username)).toEqual(["b"]);
  });

  it("treats an unknown region as everyone, and reports counts per region", () => {
    expect(view(history, { region: "atlantis" }).ranked).toHaveLength(4);
    expect(view(history, { region: null }).region).toBeNull();
    const v = view(history);
    expect(v.filters.map((f) => [f.label, f.count])).toEqual([
      ["All", 4], ["Northeast", 2], ["Southwest", 1], ["Central", 0], ["Northwest", 0], ["Southeast", 0],
    ]);
    expect(v.filters[0]!.id).toBeNull();
  });

  it("explains each match in the breakdown, newest first, with opponent display names", () => {
    const [a] = view(history).ranked;
    expect(a!.breakdown.map((b) => [b.matchId, b.result, b.opponents, b.total])).toEqual([
      ["3", "win", ["Cal"], 3],
      ["1", "win", ["Bea"], 4],
    ]);
    expect(a!.breakdown[1]!.lines).toEqual([{ label: "Result", points: 3 }, { label: "Cross-region", points: 1 }]);
  });

  it("explains matches that scored nothing", () => {
    const repeats = [m("1", 1, "a", "c"), m("2", 2, "a", "c"), m("3", 3, "a", "c")];
    const a = view(repeats).ranked.find((r) => r.username === "a")!;
    const third = a.breakdown[0]!;
    expect(third).toMatchObject({ matchId: "3", total: 0, note: "No points: repeat opponent limit", lines: [] });
  });

  it("shows when a reset wiped a player's points", () => {
    const withBelt = computeStandings({
      config: rules, asOf: at(30), players,
      initialHolders: [{ belt: "world", holders: ["a"] }],
      matches: [m("1", 1, "a", "c"), m("2", 5, "a", "c", "side1", { title: { belt: "world" } })],
    });
    const v = buildRankingsView({ standings: withBelt, displayNames: names, config: rules });
    const a = v.ranked.concat(v.notRanked).find((r) => r.username === "a")!;
    expect(a.resetAt).toBe(at(5));
    expect(a.points).toBe(0);
    expect(v.resetNote).toMatch(/World or Secondary/);
  });

  it("separates players who are hidden or under the match minimum", () => {
    const dormant = { ...rules, rankings: { ...rules.rankings, dormant: { mode: "hidden" as const, hiddenAfterDays: 90 } } };
    const v = view([m("1", 0, "a", "b"), m("2", 150, "c", "d")], { config: dormant, asOf: 160 });
    expect(v.ranked.map((r) => r.username).sort()).toEqual(["c", "d"]);
    expect(v.notRanked.map((r) => [r.username, r.notRankedReason, r.rank]).sort()).toEqual([["a", "dormant", null], ["b", "dormant", null]]);

    const minimum = { ...rules, counting: { ...rules.counting, mode: "per_match_min" as const, minMatches: 2 } };
    const v2 = view([m("1", 1, "a", "b"), m("2", 2, "a", "c")], { config: minimum });
    expect(v2.ranked.map((r) => r.username)).toEqual(["a"]);
    expect(v2.notRanked.map((r) => [r.username, r.notRankedReason]).sort()).toEqual([
      ["b", "below_minimum"], ["c", "below_minimum"], ["d", "no_matches"],
    ]);
    expect(v2.ranked[0]!.points).toBe(3.5); // average of 4 and 3
  });

  it("flags ties that no tiebreaker can split", () => {
    const v = view([m("1", 1, "a", "b", "halved"), m("2", 1, "c", "d", "halved")]);
    expect(v.ranked.every((r) => r.tieUnresolved)).toBe(true);
  });

  it("does not rank players who have never played, and does not highlight or tie-flag them", () => {
    const v = view([m("1", 1, "a", "c")]);
    expect(v.ranked.map((r) => r.username)).toEqual(["a", "c"]);
    expect(v.notRanked.map((r) => [r.username, r.notRankedReason, r.rank, r.secondaryEligible, r.tieUnresolved]).sort())
      .toEqual([["b", "no_matches", null, false, false], ["d", "no_matches", null, false, false]]);
    expect(v.notRanked[0]).toMatchObject({ points: 0, matches: 0, record: "0-0-0", breakdown: [] });
    const empty = view([]);
    expect(empty.ranked).toEqual([]);
    expect(empty.notRanked).toHaveLength(4);
  });

  it("keeps a player ranked at zero after a reset wiped their points", () => {
    const standings = computeStandings({
      config: rules, asOf: at(30), players,
      initialHolders: [{ belt: "world", holders: ["a"] }],
      matches: [m("1", 5, "a", "c", "side1", { title: { belt: "world" } })],
    });
    const v = buildRankingsView({ standings, displayNames: names, config: rules });
    expect(v.ranked.map((r) => r.username)).toContain("a");
    expect(v.ranked.map((r) => [r.username, r.rank, r.record, r.tieUnresolved])).toEqual([
      ["c", 1, "1-0-0", false], ["a", 2, "0-1-0", false],
    ]);
    expect(v.ranked.find((r) => r.username === "a")).toMatchObject({ points: 0, matches: 0 });
  });
});

describe("text helpers", () => {
  it("formats points", () => {
    expect(formatPoints(3)).toBe("3");
    expect(formatPoints(1.5)).toBe("1.5");
    expect(formatPoints(-1)).toBe("-1");
    expect(formatPoints(10 / 3)).toBe("3.33");
  });

  it("describes how points count under each mode", () => {
    const c = (mode: RulesConfig["counting"]["mode"]) => countingNote({ counting: { ...rules.counting, mode } });
    expect(c("expire")).toMatch(/age off after 10 months/);
    expect(c("best_n")).toMatch(/best 12 matches/);
    expect(c("last_n")).toMatch(/last 10 matches/);
    expect(c("per_match_min")).toMatch(/average points per match. 6 matches/);
  });
});
