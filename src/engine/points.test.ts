import { describe, expect, it } from "vitest";
import { rules, type RulesConfig } from "@/config/rules";
import { computeStandings, toRankSnapshot } from "./points";
import { DAY_MS } from "./time";
import type { BeltHolding, EngineMatch, PlayerInfo, RankSnapshot, Standings, Vacate } from "./types";

// Day 0 = Jan 1 2027, 12:00 UTC. Default asOf is day 210 (inside the 10 month window for every test).
const T0 = Date.UTC(2027, 0, 1, 12);
const at = (day: number) => new Date(T0 + day * DAY_MS).toISOString();
const when = (d: number | string) => (typeof d === "string" ? d : at(d));

function mk(
  id: string, day: number | string, a: string, b: string,
  res: "a" | "b" | "half" = "a", extra: Partial<EngineMatch> = {},
): EngineMatch {
  return {
    id, playedAt: when(day), confirmedAt: when(day), format: "singles",
    sides: [[a], [b]], result: res === "a" ? "side0" : res === "b" ? "side1" : "halved",
    ...extra,
  };
}
const title = (belt: NonNullable<EngineMatch["title"]>["belt"]) => ({ title: { belt } });

const cfg = (o: Partial<RulesConfig>): RulesConfig => ({ ...rules, ...o });

function run(
  matches: EngineMatch[],
  o: {
    config?: RulesConfig; asOf?: string | number; players?: PlayerInfo[];
    holders?: BeltHolding[]; snaps?: RankSnapshot[]; vacates?: Vacate[]; since?: string;
  } = {},
): Standings {
  return computeStandings({
    config: o.config ?? rules,
    asOf: when(o.asOf ?? 210),
    players: o.players ?? [],
    matches,
    initialHolders: o.holders,
    initialHoldersSince: o.since,
    rankSnapshots: o.snaps,
    vacates: o.vacates,
  });
}
const get = (s: Standings, u: string) => {
  const p = s.players.find((x) => x.username === u);
  if (!p) throw new Error(`no player ${u}`);
  return p;
};
const pts = (s: Standings, u: string) => get(s, u).points;
const kinds = (s: Standings, u: string, idx = -1) => {
  const b = get(s, u).breakdown;
  return (b.at(idx)?.lines ?? []).map((l) => l.kind);
};

describe("points options", () => {
  it("option A (upset bonuses): win 3, halved 1.5, loss 1", () => {
    const s = run([mk("1", 1, "a", "b"), mk("2", 2, "c", "d", "half")]);
    expect([pts(s, "a"), pts(s, "b")]).toEqual([3, 1]);
    expect([pts(s, "c"), pts(s, "d")]).toEqual([1.5, 1.5]);
  });

  it("option B (King of the Mountain): win 2, loss/tie 1, beat a champ 3, win as champ 4", () => {
    const c = cfg({ pointsPreset: "king_of_the_mountain" });
    const holders: BeltHolding[] = [{ belt: "world", holders: ["champ"] }];
    const s = run(
      [
        mk("1", 1, "a", "b"), // plain: 2 / 1
        mk("2", 2, "c", "champ"), // beat a champ: 3, champ loses 1
        mk("3", 3, "champ", "d"), // win as champ: 4
        mk("4", 4, "e", "f", "half"), // tie: 1 each
      ],
      { config: c, holders },
    );
    expect([pts(s, "a"), pts(s, "b")]).toEqual([2, 1]);
    expect(pts(s, "c")).toBe(3);
    expect(pts(s, "champ")).toBe(1 + 4);
    expect(pts(s, "d")).toBe(1);
    expect([pts(s, "e"), pts(s, "f")]).toEqual([1, 1]);
  });

  it("option B: beating the champ in a World title match (belt changes) is still 3, no extras", () => {
    const c = cfg({ pointsPreset: "king_of_the_mountain" });
    const s = run([mk("1", 1, "a", "champ", "a", title("world"))], { config: c, holders: [{ belt: "world", holders: ["champ"] }] });
    expect(pts(s, "a")).toBe(3);
    expect(s.holders.world).toEqual(["a"]);
  });

  it("option C (classic): win 2, tie 1, loss 0", () => {
    const s = run([mk("1", 1, "a", "b"), mk("2", 2, "c", "d", "half")], { config: cfg({ pointsPreset: "classic" }) });
    expect([pts(s, "a"), pts(s, "b")]).toEqual([2, 0]);
    expect([pts(s, "c"), pts(s, "d")]).toEqual([1, 1]);
  });

  it("overrides patch a preset without a new option", () => {
    const s = run([mk("1", 1, "a", "b")], { config: cfg({ pointsOverrides: { win: 5 } }) });
    expect(pts(s, "a")).toBe(5);
  });
});

describe("what counts", () => {
  it("expire: points are gone at exactly 10 months, still there a millisecond before", () => {
    const m = [mk("1", "2027-01-15T12:00:00.000Z", "a", "b")];
    expect(pts(run(m, { asOf: "2027-11-15T11:59:59.999Z" }), "a")).toBe(3);
    const gone = run(m, { asOf: "2027-11-15T12:00:00.000Z" });
    expect(pts(gone, "a")).toBe(0);
    expect(get(gone, "a").matches).toBe(0);
  });

  it("best_n keeps only the N best match scores", () => {
    const c = cfg({ counting: { ...rules.counting, mode: "best_n", bestN: 2 } });
    const s = run([mk("1", 1, "a", "b"), mk("2", 2, "a", "c"), mk("3", 3, "a", "d"), mk("4", 4, "e", "a")], { config: c });
    expect(pts(s, "a")).toBe(6); // 3, 3, 3 and 1: best two
    expect(get(s, "a").matches).toBe(2);
  });

  it("last_n keeps only the most recent N matches", () => {
    const c = cfg({ counting: { ...rules.counting, mode: "last_n", lastN: 2 } });
    const s = run([mk("1", 1, "a", "b"), mk("2", 2, "a", "c"), mk("3", 3, "d", "a")], { config: c });
    expect(pts(s, "a")).toBe(3 + 1); // the day 2 win and the day 3 loss
  });

  it("per_match_min ranks by average and leaves players under the minimum unranked", () => {
    const c = cfg({ counting: { ...rules.counting, mode: "per_match_min", minMatches: 3 } });
    const s = run([mk("1", 1, "x", "p"), mk("2", 2, "x", "q"), mk("3", 3, "x", "r"), mk("4", 4, "a", "p"), mk("5", 5, "a", "q")], { config: c });
    expect(get(s, "x")).toMatchObject({ points: 3, totalPoints: 9, qualified: true, rank: 1 });
    expect(get(s, "a")).toMatchObject({ points: 3, totalPoints: 6, qualified: false, rank: null });
  });
});

describe("resets", () => {
  const holders: BeltHolding[] = [{ belt: "world", holders: ["champ"] }];

  it("losing the World belt wipes points up to and including that match; later matches count", () => {
    const s = run(
      [mk("1", 0, "champ", "c"), mk("2", 5, "champ", "b", "b", title("world")), mk("3", 10, "champ", "c")],
      { holders },
    );
    expect(pts(s, "champ")).toBe(3); // only the day 10 win
    expect(get(s, "champ").resetAt).toBe(at(5));
    expect(pts(s, "b")).toBe(3 + 3); // win + belt
    expect(s.holders.world).toEqual(["b"]);
  });

  it("a successful defense does not reset", () => {
    const s = run([mk("1", 0, "champ", "c"), mk("2", 5, "champ", "b", "a", title("world"))], { holders });
    expect(pts(s, "champ")).toBe(3 + 3 + 2);
  });

  it("vacating counts as a title loss", () => {
    const s = run([mk("1", 0, "champ", "c")], {
      holders, vacates: [{ id: "v1", at: at(5), belt: "world", players: ["champ"] }],
    });
    expect(pts(s, "champ")).toBe(0);
    expect(s.holders.world).toBeUndefined();
  });

  it("world_secondary mode does not reset for the Open belt; every_belt does; none never does", () => {
    const open: BeltHolding[] = [{ belt: "open", holders: ["x"] }];
    const matches = [mk("1", 0, "x", "c"), mk("2", 5, "x", "b", "b", title("open"))];
    expect(pts(run(matches, { holders: open }), "x")).toBe(3 + 1);
    expect(pts(run(matches, { holders: open, config: cfg({ resets: "every_belt" }) }), "x")).toBe(0);
    const world = [mk("1", 0, "champ", "c"), mk("2", 5, "champ", "b", "b", title("world"))];
    expect(pts(run(world, { holders, config: cfg({ resets: "none" }) }), "champ")).toBe(3 + 1);
  });

  it("resets the Secondary belt holder too", () => {
    const s = run([mk("1", 0, "sec", "c"), mk("2", 5, "sec", "b", "b", title("secondary"))], {
      holders: [{ belt: "secondary", holders: ["sec"] }],
    });
    expect(pts(s, "sec")).toBe(0);
  });

  it("tag belts reset both partners only under every_belt", () => {
    const tag = (c: RulesConfig) =>
      run(
        [{ ...mk("1", 5, "a", "c", "b", title("tag_best_ball")), format: "tag", sides: [["a", "b"], ["c", "d"]] }],
        { config: c, holders: [{ belt: "tag_best_ball", holders: ["a", "b"] }] },
      );
    const normal = tag(rules);
    expect(pts(normal, "a")).toBe(1);
    expect(normal.holders.tag_best_ball).toEqual(["c", "d"]);
    expect(pts(normal, "c")).toBe(3 + 3);
    expect(pts(tag(cfg({ resets: "every_belt" })), "a")).toBe(0);
  });
});

describe("anti-gaming", () => {
  it("repeat opponent: the 2nd match scores, the 3rd inside 90 days scores zero, later ones score again", () => {
    const s = run([
      mk("1", 0, "a", "b"), mk("2", 10, "a", "b"), mk("3", 20, "a", "b"),
      mk("4", 95, "a", "b"), // window (5,95] holds days 10, 20, 95: still the 3rd
      mk("5", 125, "a", "b"), // window (35,125] holds days 95, 125: the 2nd
    ]);
    const lines = get(s, "a").breakdown.map((e) => e.total);
    expect(lines).toEqual([3, 3, 0, 0, 3]);
    expect(get(s, "a").breakdown[2]?.zeroedBy).toBe("repeat_opponent");
    expect(pts(s, "b")).toBe(1 + 1 + 0 + 0 + 1);
  });

  it("repeat opponent applies per player in tag and dual matches", () => {
    const team = (id: string, day: number): EngineMatch => ({
      ...mk(id, day, "a", "c"), format: "dual", sides: [["a", "b"], ["c", "d"]],
    });
    const s = run([team("1", 0), team("2", 5), team("3", 10), mk("4", 12, "a", "e")]);
    expect(get(s, "a").breakdown.map((e) => e.total)).toEqual([4.5, 4.5, 0, 3]);
    expect(get(s, "c").breakdown.map((e) => e.total)).toEqual([1.5, 1.5, 0]);
  });

  it("monthly loss cap: loss points stop at 4 per calendar month and start again next month", () => {
    const s = run([
      mk("1", 1, "a", "b"), mk("2", 2, "c", "b"), mk("3", 3, "d", "b"), mk("4", 4, "e", "b"),
      mk("5", 5, "f", "b"), mk("6", 6, "g", "b"),
      mk("7", 40, "h", "b"), // February
    ]);
    expect(pts(s, "b")).toBe(4 + 1);
    expect(kinds(s, "b", 4)).toEqual(["base", "loss_cap"]);
  });

  it("monthly loss cap includes dual challenge losses (after the multiplier)", () => {
    const dual: EngineMatch = { ...mk("5", 5, "a", "c"), format: "dual", sides: [["w", "x"], ["b", "y"]] };
    const s = run([mk("1", 1, "a", "b"), mk("2", 2, "c", "b"), mk("3", 3, "d", "b"), mk("4", 4, "e", "b"), dual]);
    expect(pts(s, "b")).toBe(4);
    expect(pts(s, "y")).toBe(1.5); // a different player's own cap is untouched
  });

  it("dual challenge pays every point at the multiplier", () => {
    const dual: EngineMatch = { ...mk("1", 1, "a", "c"), format: "dual", sides: [["a", "b"], ["c", "d"]] };
    const s = run([dual]);
    expect([pts(s, "a"), pts(s, "b")]).toEqual([4.5, 4.5]);
    expect([pts(s, "c"), pts(s, "d")]).toEqual([1.5, 1.5]);
    expect(pts(run([dual], { config: cfg({ dualMultiplier: 2 }) }), "a")).toBe(6);
  });

  it("belt bonus pays once per (winner, previous holder) pair per season", () => {
    const holders: BeltHolding[] = [{ belt: "world", holders: ["b"] }];
    const s = run(
      [
        mk("1", 0, "a", "b", "a", title("world")), // a takes it: 3 + 3
        mk("2", 100, "b", "a", "a", title("world")), // b takes it back: 3 + 3
        mk("3", 200, "a", "b", "a", title("world")), // a again: pair already paid this season
      ],
      { holders },
    );
    // The day 100 loss reset a, so only day 200 remains: a win with no belt bonus (pair already paid).
    expect(get(s, "a").breakdown.map((e) => e.lines.map((l) => l.kind))).toEqual([["base"]]);
    expect(pts(s, "a")).toBe(3);
    expect(pts(s, "b")).toBe(0); // lost the belt on day 200: reset
  });

  it("belt bonus pays again in a new season", () => {
    const holders: BeltHolding[] = [{ belt: "world", holders: ["b"] }];
    const s = run(
      [
        mk("1", "2027-10-01T12:00:00Z", "a", "b", "a", title("world")), // season 2026
        mk("2", "2027-12-15T12:00:00Z", "b", "a", "a", title("world")),
        mk("3", "2028-02-20T12:00:00Z", "a", "b", "a", title("world")), // season 2027: new pair
      ],
      { holders, asOf: "2028-03-01T12:00:00Z" },
    );
    expect(kinds(s, "a", -1)).toEqual(["base", "belt_won"]);
  });

  it("belt bonus is not paid on the Open belt, but wins still score", () => {
    const s = run([mk("1", 1, "a", "x", "a", title("open"))], { holders: [{ belt: "open", holders: ["x"] }] });
    expect(pts(s, "a")).toBe(3);
    expect(s.holders.open).toEqual(["a"]);
  });

  it("a vacant belt goes to the winner of the first match for it", () => {
    const s = run([mk("1", 1, "a", "b", "a", title("secondary"))]);
    expect(pts(s, "a")).toBe(3 + 3);
    expect(s.holders.secondary).toEqual(["a"]);
  });
});

describe("upset bonus", () => {
  const snap = (day: number, ranks: Record<string, number>): RankSnapshot => ({ takenAt: at(day), ranks });

  it("pays +1 per 5 spots the opponent is above the winner", () => {
    const s = run([mk("1", 30, "w", "o")], { snaps: [snap(29, { o: 1, w: 15 })] });
    expect(pts(s, "w")).toBe(3 + 2);
    expect(kinds(s, "w")).toEqual(["base", "upset"]);
  });

  it("does not pay under 5 spots or when the winner is the favourite", () => {
    expect(pts(run([mk("1", 30, "w", "o")], { snaps: [snap(29, { o: 1, w: 5 })] }), "w")).toBe(3);
    expect(pts(run([mk("1", 30, "w", "o")], { snaps: [snap(29, { o: 9, w: 2 })] }), "w")).toBe(3);
  });

  it("is capped at +3", () => {
    const s = run([mk("1", 30, "w", "o")], { snaps: [snap(29, { o: 1, w: 40 })] });
    expect(pts(s, "w")).toBe(3 + 3);
  });

  it("anti-tanking: uses the winner's best rank in the prior 60 days, not their current rank", () => {
    const snaps = [snap(5, { w: 5, o: 1 }), snap(29, { w: 30, o: 1 })];
    expect(pts(run([mk("1", 30, "w", "o")], { snaps }), "w")).toBe(3); // 5 - 1 = 4 spots: no bonus
  });

  it("anti-tanking lookback is exactly the configured window: an older best rank is ignored", () => {
    const snaps = [snap(-40, { w: 5, o: 1 }), snap(29, { w: 30, o: 1 })]; // 70 days before day 30
    expect(pts(run([mk("1", 30, "w", "o")], { snaps }), "w")).toBe(3 + 3);
    const edge = [snap(-30, { w: 5, o: 1 }), snap(29, { w: 30, o: 1 })]; // exactly 60 days: inside
    expect(pts(run([mk("1", 30, "w", "o")], { snaps: edge }), "w")).toBe(3);
  });

  it("reads the opponent's rank at confirmation time, not when the round was played", () => {
    const match = mk("1", 30, "w", "o", "a", { confirmedAt: at(31) });
    const snaps = [snap(29, { o: 30, w: 15 }), snap(30.5, { o: 1, w: 15 })];
    expect(pts(run([match], { snaps }), "w")).toBe(3 + 2);
    expect(pts(run([match], { snaps: [snap(29, { o: 30, w: 15 }), snap(32, { o: 1, w: 15 })] }), "w")).toBe(3);
  });

  it("gives nothing when either player is unranked", () => {
    expect(pts(run([mk("1", 30, "w", "o")], { snaps: [snap(29, { o: 1 })] }), "w")).toBe(3);
  });

  it("long-shot loss: -1 for losing to someone more than 10 spots above", () => {
    const lost = (oRank: number) =>
      pts(run([mk("1", 30, "o", "l")], { snaps: [snap(29, { o: oRank, l: 20 })] }), "l");
    expect(lost(5)).toBe(1 - 1); // 15 spots above
    expect(lost(9)).toBe(1 - 1); // 11 spots
    expect(lost(10)).toBe(1); // exactly 10: not more than 10
  });
});

describe("cross-region", () => {
  const players: PlayerInfo[] = [
    { username: "a", region: "northeast" }, { username: "b", region: "southwest" },
    { username: "c", region: "northeast" },
  ];
  it("pays +1 to both players, win or lose, only across regions", () => {
    const s = run([mk("1", 1, "a", "b"), mk("2", 2, "a", "c")], { players });
    expect(pts(s, "a")).toBe(3 + 1 + 3);
    expect(pts(s, "b")).toBe(1 + 1);
    expect(pts(s, "c")).toBe(1);
    expect(pts(run([mk("1", 1, "a", "b", "half")], { players }), "a")).toBe(1.5 + 1);
  });
  it("is skipped when a region is unknown", () => {
    expect(pts(run([mk("1", 1, "a", "zz")], { players }), "a")).toBe(3);
  });
});

describe("title defenses", () => {
  const holders: BeltHolding[] = [{ belt: "world", holders: ["champ"] }];
  it("a successful defense pays +2", () => {
    const s = run([mk("1", 1, "champ", "c", "a", title("world"))], { holders });
    expect(pts(s, "champ")).toBe(3 + 2);
    expect(pts(s, "c")).toBe(1);
  });
  it("a halved title match with the champ retaining counts as a defense, unless config says no", () => {
    const m = [mk("1", 1, "champ", "c", "half", title("world"))];
    const s = run(m, { holders });
    expect(pts(s, "champ")).toBe(1.5 + 2);
    expect(s.holders.world).toEqual(["champ"]);
    expect(pts(run(m, { holders, config: cfg({ halvedTitleCountsAsDefense: false }) }), "champ")).toBe(1.5);
  });
  it("no defense bonus on the Open belt", () => {
    const s = run([mk("1", 1, "x", "c", "a", title("open"))], { holders: [{ belt: "open", holders: ["x"] }] });
    expect(pts(s, "x")).toBe(3);
  });
  it("warns and scores as a plain match when the title match does not involve the holder", () => {
    const s = run([mk("1", 1, "a", "b", "a", title("world"))], { holders });
    expect(s.warnings).toHaveLength(1);
    expect(pts(s, "a")).toBe(3);
    expect(s.holders.world).toEqual(["champ"]);
  });
});

describe("forfeits", () => {
  const holders: BeltHolding[] = [{ belt: "world", holders: ["champ"] }];
  const prior = mk("0", 0, "champ", "c"); // champ has 3 points
  const missed = mk("1", 5, "champ", "k", "b", { ...title("world"), forfeit: "missed_defense" });

  it("missed defense (default): counts as a loss; contender wins the belt with win points; champ resets", () => {
    const s = run([prior, missed], { holders });
    expect(pts(s, "k")).toBe(3 + 3);
    expect(pts(s, "champ")).toBe(0);
    expect(s.holders.world).toEqual(["k"]);
  });

  it("missed defense (strip): champ resets, contender takes the belt with no points", () => {
    const s = run([prior, missed], { holders, config: cfg({ missedDefense: "strip" }) });
    expect(pts(s, "k")).toBe(0);
    expect(get(s, "k").breakdown[0]?.zeroedBy).toBe("stripped");
    expect(pts(s, "champ")).toBe(0);
    expect(s.holders.world).toEqual(["k"]);
  });

  it("missed defense (free extension then loss): scored as a loss", () => {
    const s = run([prior, missed], { holders, config: cfg({ missedDefense: "free_extension_then_loss" }) });
    expect(pts(s, "k")).toBe(6);
  });

  it("an ordinary forfeit scores like any other result", () => {
    const s = run([mk("1", 1, "a", "b", "a", { forfeit: "forfeit" })]);
    expect([pts(s, "a"), pts(s, "b")]).toEqual([3, 1]);
  });
});

describe("rankings", () => {
  it("breaks ties by wins, then head-to-head, then most recent win (configurable order)", () => {
    // x: one win (3). y: two halves (1.5 + 1.5). Tied on 3 points; x has more wins.
    const wins = run([mk("1", 1, "x", "p"), mk("2", 2, "y", "q", "half"), mk("3", 3, "y", "r", "half")]);
    expect(get(wins, "x").rank).toBeLessThan(get(wins, "y").rank!);

    // u and v: 4 points and 1 win each. u beat v head to head, v won most recently.
    const m = [mk("1", 1, "u", "v"), mk("2", 2, "z", "u"), mk("3", 3, "v", "w")];
    const h2h = run(m);
    expect(pts(h2h, "u")).toBe(pts(h2h, "v"));
    expect(get(h2h, "u").rank).toBeLessThan(get(h2h, "v").rank!);
    const recent = run(m, { config: cfg({ rankings: { ...rules.rankings, tiebreakers: ["wins", "most_recent_win", "head_to_head"] } }) });
    expect(get(recent, "v").rank).toBeLessThan(get(recent, "u").rank!);
  });

  it("flags ties no tiebreaker can split and orders them by username", () => {
    const s = run([mk("1", 1, "a", "b", "half"), mk("2", 1, "c", "d", "half")]);
    expect(s.players.map((p) => p.username).slice(0, 4)).toEqual(["a", "b", "c", "d"]);
    expect(get(s, "a").tieUnresolved).toBe(true);
  });

  it("dormant hidden mode drops a player after 90 days without a match, and brings them back", () => {
    const c = cfg({ rankings: { ...rules.rankings, dormant: { mode: "hidden", hiddenAfterDays: 90 } } });
    const quiet = run([mk("1", 0, "a", "b"), mk("2", 150, "c", "d")], { config: c, asOf: 160 });
    expect(get(quiet, "a")).toMatchObject({ hidden: true, rank: null });
    expect(get(quiet, "c").hidden).toBe(false);
    const back = run([mk("1", 0, "a", "b"), mk("2", 150, "c", "d"), mk("3", 155, "a", "e")], { config: c, asOf: 160 });
    expect(get(back, "a").hidden).toBe(false);
    const off = run([mk("1", 0, "a", "b")], { asOf: 160 });
    expect(get(off, "a").hidden).toBe(false);
  });

  it("builds a rank snapshot from standings", () => {
    const s = run([mk("1", 1, "a", "b")]);
    expect(toRankSnapshot(s)).toEqual({ takenAt: at(210), ranks: { a: 1, b: 2 } });
  });
});

describe("history handling", () => {
  it("ignores voided, unconfirmed and future matches", () => {
    const s = run([
      mk("1", 1, "a", "b", "a", { voided: true }),
      mk("2", 2, "a", "b", "a", { confirmedAt: null }),
      mk("3", 500, "a", "b"),
      mk("4", 3, "a", "b", "a", { confirmedAt: at(400) }),
    ]);
    expect(s.players).toEqual([]);
  });

  it("is deterministic and independent of input order", () => {
    const matches = [mk("1", 1, "a", "b"), mk("2", 2, "b", "c"), mk("3", 3, "c", "a", "half"), mk("4", 4, "a", "b")];
    const forward = run(matches);
    expect(run(matches)).toEqual(forward);
    expect(run([...matches].reverse())).toEqual(forward);
  });

  it("can be recomputed as of any past date", () => {
    const matches = [mk("1", 1, "a", "b"), mk("2", 50, "a", "c")];
    expect(pts(run(matches, { asOf: 10 }), "a")).toBe(3);
    expect(pts(run(matches, { asOf: 60 }), "a")).toBe(6);
  });
});

describe("reign history", () => {
  const holders: BeltHolding[] = [{ belt: "world", holders: ["champ"], note: "Starting champion" }];
  const world = (s: Standings) => s.reigns.filter((r) => r.belt === "world");

  it("starts the starting reign at the given time with its note", () => {
    const s = run([], { holders, since: at(-3) });
    expect(world(s)).toEqual([
      { belt: "world", holders: ["champ"], startedAt: at(-3), endedAt: null, defenses: 0, wonHow: "starting", note: "Starting champion", lostHow: null },
    ]);
  });

  it("counts wins and halved matches as defenses, but not non-title matches", () => {
    const s = run(
      [mk("1", 1, "champ", "a", "a", title("world")), // win
       mk("2", 2, "champ", "b", "half", title("world")), // halved: retains
       mk("3", 3, "champ", "c")], // not a title match
      { holders },
    );
    expect(world(s)).toHaveLength(1);
    expect(world(s)[0]?.defenses).toBe(2);
    expect(world(s)[0]?.lastDefenseAt).toBe(at(2));
    expect(run([mk("1", 2, "champ", "b", "half", title("world"))], {
      holders, config: cfg({ halvedTitleCountsAsDefense: false }),
    }).reigns[0]?.defenses).toBe(0);
  });

  it("a title change ends the old reign and starts a new one with the right links", () => {
    const s = run(
      [mk("1", 1, "champ", "a", "a", title("world")), mk("2", 5, "champ", "b", "b", title("world")),
       mk("3", 9, "b", "c", "a", title("world"))],
      { holders, since: at(0) },
    );
    expect(world(s)).toEqual([
      { belt: "world", holders: ["champ"], startedAt: at(0), endedAt: at(5), defenses: 1, lastDefenseAt: at(1), wonHow: "starting", note: "Starting champion", lostHow: "match", lostMatchId: "2", lostTo: ["b"] },
      { belt: "world", holders: ["b"], startedAt: at(5), endedAt: null, defenses: 1, lastDefenseAt: at(9), wonHow: "match", wonMatchId: "2", defeated: ["champ"], lostHow: null },
    ]);
    expect(s.holders.world).toEqual(["b"]);
  });

  it("a win for a challenger on a vacant belt starts a reign with nobody defeated; a halved match does not", () => {
    const halved = run([mk("1", 1, "a", "b", "half", title("world"))]);
    expect(halved.reigns).toEqual([]);
    const won = run([mk("1", 1, "a", "b", "a", title("world"))]);
    expect(won.reigns).toEqual([
      { belt: "world", holders: ["a"], startedAt: at(1), endedAt: null, defenses: 0, wonHow: "match", wonMatchId: "1", defeated: [], lostHow: null },
    ]);
  });

  it("a vacate ends the reign as vacated", () => {
    const s = run([], { holders, since: at(0), vacates: [{ id: "v1", at: at(5), belt: "world", players: ["champ"] }] });
    expect(world(s)[0]).toMatchObject({ endedAt: at(5), lostHow: "vacated" });
    expect(world(s)[0]?.lostTo).toBeUndefined();
  });

  it("tag belts track both partners", () => {
    const s = run(
      [{ ...mk("1", 1, "a", "c", "b", title("tag_best_ball")), format: "tag", sides: [["a", "b"], ["c", "d"]] }],
      { holders: [{ belt: "tag_best_ball", holders: ["a", "b"] }] },
    );
    expect(s.reigns.map((r) => [r.holders, r.endedAt === null])).toEqual([[["a", "b"], false], [["c", "d"], true]]);
  });
});

describe("records and ranks after a reset", () => {
  const holders: BeltHolding[] = [{ belt: "world", holders: ["champ"] }];
  const players: PlayerInfo[] = ["champ", "x", "y", "z"].map((username) => ({ username, region: null }));

  it("a belt loss resets points but keeps the loser's record", () => {
    const s = run([mk("1", 1, "champ", "y"), mk("2", 5, "x", "champ", "a", title("world"))], { holders, players });
    const champ = get(s, "champ");
    expect(champ.points).toBe(0);
    expect(champ.matches).toBe(0);
    expect(champ.record).toEqual({ wins: 1, losses: 1, halved: 0 });
    expect(get(s, "x").record).toEqual({ wins: 1, losses: 0, halved: 0 });
  });

  it("does not rank players who never played, so a reset player is not tied with them", () => {
    const s = run([mk("1", 5, "x", "champ", "a", title("world"))], { holders, players });
    expect(s.players.map((p) => [p.username, p.rank, p.tieUnresolved])).toEqual([
      ["x", 1, false], ["champ", 2, false], ["y", null, false], ["z", null, false],
    ]);
    expect(toRankSnapshot(s).ranks).toEqual({ x: 1, champ: 2 });
  });
});
