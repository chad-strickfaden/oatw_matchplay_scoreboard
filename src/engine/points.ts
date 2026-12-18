import {
  resetBelts,
  resolvePointsTable,
  type BeltId,
  type Region,
  type RulesConfig,
} from "@/config/rules";
import { rankLookup } from "./ranks";
import { DAY_MS, addMonthsUTC, monthKey, seasonKey } from "./time";
import type {
  EngineInput,
  EngineMatch,
  PlayerStanding,
  PointEntry,
  PointLine,
  RankSnapshot,
  Reign,
  Standings,
  Vacate,
} from "./types";

/**
 * Pure and deterministic: the same input always gives the same standings.
 * Points are replayed from history every time; nothing is stored as a running total.
 */

type Item =
  | { kind: "match"; ms: number; id: string; m: EngineMatch }
  | { kind: "vacate"; ms: number; id: string; v: Vacate };

interface Entry extends PointEntry {
  seq: number;
  atMs: number;
}

const sameSet = (a: readonly string[] | undefined, b: readonly string[]) =>
  !!a && a.length === b.length && [...a].sort().join("\n") === [...b].sort().join("\n");

const sorted = (a: readonly string[]) => [...a].sort();

export function computeStandings(input: EngineInput): Standings {
  const { config } = input;
  const table = resolvePointsTable(config);
  const asOfMs = Date.parse(input.asOf);
  const ranks = rankLookup(input.rankSnapshots);
  const resets = new Set<BeltId>(resetBelts(config));
  const warnings: string[] = [];

  const regionOf = new Map<string, Region | null>();
  for (const p of input.players) regionOf.set(p.username, p.region);

  // ---- Build the chronological item list --------------------------------
  const items: Item[] = [];
  for (const m of input.matches) {
    if (m.voided || !m.confirmedAt) continue;
    const ms = Date.parse(m.playedAt);
    if (ms > asOfMs || Date.parse(m.confirmedAt) > asOfMs) continue;
    items.push({ kind: "match", ms, id: m.id, m });
    for (const u of m.sides.flat()) if (!regionOf.has(u)) regionOf.set(u, null);
  }
  for (const v of input.vacates ?? []) {
    const ms = Date.parse(v.at);
    if (ms > asOfMs) continue;
    items.push({ kind: "vacate", ms, id: v.id, v });
    for (const u of v.players) if (!regionOf.has(u)) regionOf.set(u, null);
  }
  items.sort(
    (a, b) =>
      a.ms - b.ms ||
      (a.kind === b.kind ? 0 : a.kind === "match" ? -1 : 1) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );

  // ---- Replay state ------------------------------------------------------
  const holders = new Map<BeltId, string[]>();
  const reigns: Reign[] = [];
  const live = new Map<BeltId, Reign>();
  const startReign = (r: Omit<Reign, "endedAt" | "defenses" | "lostHow">) => {
    const reign: Reign = { ...r, endedAt: null, defenses: 0, lostHow: null };
    reigns.push(reign);
    live.set(r.belt, reign);
  };
  const endReign = (belt: BeltId, endedAt: string, how: "match" | "vacated", matchId?: string, to?: string[]) => {
    const reign = live.get(belt);
    if (!reign) return;
    Object.assign(reign, { endedAt, lostHow: how, ...(matchId ? { lostMatchId: matchId } : {}), ...(to ? { lostTo: to } : {}) });
    live.delete(belt);
  };
  for (const h of input.initialHolders ?? []) {
    holders.set(h.belt, sorted(h.holders));
    startReign({
      belt: h.belt, holders: sorted(h.holders), startedAt: input.initialHoldersSince ?? new Date(0).toISOString(),
      wonHow: "starting", ...(h.note ? { note: h.note } : {}),
    });
  }

  const entries = new Map<string, Entry[]>();
  const resetSeq = new Map<string, number>();
  const resetAt = new Map<string, string>();
  const beltPairsPaid = new Set<string>();
  const lossUsed = new Map<string, number>();
  const pairTimes = new Map<string, number[]>();
  const lastMatchMs = new Map<string, number>();

  const champOf = (u: string) => config.champBelts.some((b) => holders.get(b)?.includes(u));

  const applyReset = (players: readonly string[], seq: number, at: string) => {
    for (const p of players) {
      resetSeq.set(p, seq);
      resetAt.set(p, at);
    }
  };

  items.forEach((item, seq) => {
    if (item.kind === "vacate") {
      const { v } = item;
      if (!sameSet(holders.get(v.belt), v.players)) {
        warnings.push(`vacate ${v.id}: ${v.players.join("+")} do not hold ${v.belt}`);
      }
      holders.delete(v.belt);
      endReign(v.belt, v.at, "vacated");
      if (resets.has(v.belt)) applyReset(v.players, seq, v.at);
      return;
    }

    const { m, ms } = item;
    const confirmedMs = Date.parse(m.confirmedAt as string);
    const [s0, s1] = m.sides;
    const winnerSide = m.result === "side0" ? 0 : m.result === "side1" ? 1 : null;

    // Title context. Mismatched holders are a data problem: warn and score as a plain match.
    let belt: BeltId | null = null;
    let prevHolders: string[] = [];
    let defenderSide: 0 | 1 | null = null;
    if (m.title) {
      const current = holders.get(m.title.belt);
      if (!current) {
        belt = m.title.belt; // vacant
      } else if (sameSet(current, s0)) {
        belt = m.title.belt;
        defenderSide = 0;
        prevHolders = current;
      } else if (sameSet(current, s1)) {
        belt = m.title.belt;
        defenderSide = 1;
        prevHolders = current;
      } else {
        warnings.push(
          `match ${m.id}: ${m.title.belt} is held by ${current.join("+")}, who are not in the match; scored as a non-title match`,
        );
      }
    }
    const titleChange =
      belt !== null && winnerSide !== null && (defenderSide === null || winnerSide !== defenderSide);
    const stripped = m.forfeit === "missed_defense" && config.missedDefense === "strip";

    // Repeat-opponent bookkeeping happens for every match, scored or not.
    for (const a of s0) {
      for (const b of s1) {
        const key = [a, b].sort().join("|");
        const list = pairTimes.get(key) ?? [];
        list.push(ms);
        pairTimes.set(key, list);
      }
    }

    const month = monthKey(ms);
    const season = seasonKey(ms);
    const multiplier = m.format === "dual" ? config.dualMultiplier : 1;
    const seen = new Set<string>();

    ([0, 1] as const).forEach((side) => {
      const team = side === 0 ? s0 : s1;
      const opp = side === 0 ? s1 : s0;
      for (const p of team) {
        if (seen.has(p)) continue;
        seen.add(p);
        lastMatchMs.set(p, ms);

        const result: PointEntry["result"] =
          winnerSide === null ? "halved" : winnerSide === side ? "win" : "loss";
        const entry: Entry = {
          seq, atMs: ms, matchId: m.id, at: m.playedAt, result, opponents: [...opp], lines: [], total: 0,
        };

        // Repeat-opponent limit: per player, rolling window, counts every non-voided match.
        const { limit, windowDays } = config.antiGaming.repeatOpponent;
        const repeated = opp.some((o) => {
          const times = pairTimes.get([p, o].sort().join("|")) ?? [];
          return times.filter((t) => t > ms - windowDays * DAY_MS && t <= ms).length > limit;
        });

        if (stripped) {
          entry.zeroedBy = "stripped";
        } else if (repeated) {
          entry.zeroedBy = "repeat_opponent";
        } else {
          scoreEntry(entry, side, p, opp);
        }
        const list = entries.get(p) ?? [];
        list.push(entry);
        entries.set(p, list);
      }
    });

    function scoreEntry(entry: Entry, side: 0 | 1, p: string, opp: string[]) {
      const lines: PointLine[] = [];
      const res = entry.result;
      const oppIsChamp = opp.some(champOf);

      let base = res === "win" ? table.win : res === "halved" ? table.halved : table.loss;
      if (res === "win") {
        if (table.winAsChamp !== null && champOf(p)) base = table.winAsChamp;
        else if (table.beatChamp !== null && oppIsChamp) base = table.beatChamp;
      }
      lines.push({ kind: "base", points: base });

      // Upset bonus: opponent's rank at confirmation vs the winner's best rank in the lookback.
      if (res === "win" && table.upsetPerSpots !== null) {
        const oppRank = bestOf(opp.map((o) => ranks.rankAt(o, confirmedMs)));
        const winnerBest = ranks.bestRankBetween(
          p,
          confirmedMs - config.antiGaming.rankLookbackDays * DAY_MS,
          confirmedMs,
        );
        if (oppRank !== undefined && winnerBest !== undefined) {
          const bonus = Math.min(
            table.upsetCap,
            Math.floor((winnerBest - oppRank) / table.upsetPerSpots),
          );
          if (bonus > 0) lines.push({ kind: "upset", points: bonus });
        }
      }

      // Long-shot loss: lost to someone more than N spots above you.
      if (res === "loss" && table.longShotLoss !== 0) {
        const oppRank = bestOf(opp.map((o) => ranks.rankAt(o, confirmedMs)));
        const myRank = ranks.rankAt(p, confirmedMs);
        if (oppRank !== undefined && myRank !== undefined && myRank - oppRank > table.longShotSpots) {
          lines.push({ kind: "long_shot_loss", points: table.longShotLoss });
        }
      }

      // Cross-region: any opponent from another home region, win, loss or halved.
      const myRegion = regionOf.get(p) ?? null;
      if (
        table.crossRegion !== 0 &&
        myRegion &&
        opp.some((o) => {
          const r = regionOf.get(o) ?? null;
          return r !== null && r !== myRegion;
        })
      ) {
        lines.push({ kind: "cross_region", points: table.crossRegion });
      }

      // Belt won: challenger wins. Once per (winner, previous holder) pair per season, not Open.
      if (
        titleChange && winnerSide === side && belt !== null &&
        table.beltWon !== 0 && !config.beltBonusExcludedBelts.includes(belt)
      ) {
        if (prevHolders.length === 0) {
          lines.push({ kind: "belt_won", points: table.beltWon });
        } else {
          const key = `${season}|${p}|${prevHolders.join("+")}`;
          if (!beltPairsPaid.has(key)) {
            beltPairsPaid.add(key);
            lines.push({ kind: "belt_won", points: table.beltWon });
          }
        }
      }

      // Successful defense.
      if (
        belt !== null && defenderSide === side && table.defense !== 0 &&
        config.defenseBonusBelts.includes(belt) &&
        (res === "win" || (res === "halved" && config.halvedTitleCountsAsDefense))
      ) {
        lines.push({ kind: "defense", points: table.defense });
      }

      // Dual challenge multiplier on everything so far.
      let lossPoints = res === "loss" ? base : 0;
      if (multiplier !== 1) {
        const sum = lines.reduce((t, l) => t + l.points, 0);
        lines.push({ kind: "dual_multiplier", points: sum * (multiplier - 1) });
        lossPoints *= multiplier;
      }

      // Monthly cap on loss points (after the multiplier).
      if (lossPoints > 0) {
        const usedKey = `${p}|${month}`;
        const used = lossUsed.get(usedKey) ?? 0;
        const allowed = Math.max(0, config.antiGaming.monthlyLossCap - used);
        const granted = Math.min(lossPoints, allowed);
        lossUsed.set(usedKey, used + granted);
        if (granted < lossPoints) lines.push({ kind: "loss_cap", points: granted - lossPoints });
      }

      entry.lines = lines;
      entry.total = lines.reduce((t, l) => t + l.points, 0);
    }

    // A champ who keeps the belt has defended it.
    if (
      belt !== null && defenderSide !== null && !titleChange &&
      (winnerSide !== null || config.halvedTitleCountsAsDefense)
    ) {
      const reign = live.get(belt);
      if (reign) {
        reign.defenses += 1;
        reign.lastDefenseAt = m.playedAt;
      }
    }

    // Belt changes hands, and the loser(s) may reset.
    if (titleChange && belt !== null && winnerSide !== null) {
      const winners = sorted(m.sides[winnerSide]);
      endReign(belt, m.playedAt, "match", m.id, winners);
      startReign({ belt, holders: winners, startedAt: m.playedAt, wonHow: "match", wonMatchId: m.id, defeated: sorted(prevHolders) });
      holders.set(belt, winners);
      if (resets.has(belt)) applyReset(prevHolders, seq, m.playedAt);
    }
  });

  return buildStandings(input, config, asOfMs, regionOf, entries, resetSeq, resetAt, lastMatchMs, holders, reigns, warnings);
}

function bestOf(values: (number | undefined)[]): number | undefined {
  const defined = values.filter((v): v is number => v !== undefined);
  return defined.length ? Math.min(...defined) : undefined;
}

function buildStandings(
  input: EngineInput,
  config: RulesConfig,
  asOfMs: number,
  regionOf: Map<string, Region | null>,
  entries: Map<string, Entry[]>,
  resetSeq: Map<string, number>,
  resetAt: Map<string, string>,
  lastMatchMs: Map<string, number>,
  holders: Map<BeltId, string[]>,
  reigns: Reign[],
  warnings: string[],
): Standings {
  const { counting } = config;
  const standings: PlayerStanding[] = [];

  for (const [username, region] of regionOf) {
    const all = entries.get(username) ?? [];
    const afterReset = all.filter(
      (e) => e.seq > (resetSeq.get(username) ?? -1),
    );

    let counted: Entry[];
    switch (counting.mode) {
      case "expire":
        // Points are gone at exactly N months.
        counted = afterReset.filter((e) => addMonthsUTC(e.atMs, counting.expireMonths) > asOfMs);
        break;
      case "best_n":
        counted = [...afterReset].sort((a, b) => b.total - a.total || a.atMs - b.atMs).slice(0, counting.bestN);
        break;
      case "last_n":
        counted = afterReset.slice(-counting.lastN);
        break;
      case "per_match_min":
        counted = afterReset;
        break;
    }
    counted = [...counted].sort((a, b) => a.seq - b.seq);

    const totalPoints = counted.reduce((t, e) => t + e.total, 0);
    const matches = counted.length;
    const wins = counted.filter((e) => e.result === "win");
    const qualified = counting.mode !== "per_match_min" || matches >= counting.minMatches;
    const points =
      counting.mode === "per_match_min" ? (matches ? totalPoints / matches : 0) : totalPoints;

    const last = lastMatchMs.get(username);
    const dormant = config.rankings.dormant;
    const hidden =
      dormant.mode === "hidden" && last !== undefined && asOfMs - last > dormant.hiddenAfterDays * DAY_MS;

    standings.push({
      username,
      region,
      rank: null,
      points,
      totalPoints,
      matches,
      wins: wins.length,
      losses: counted.filter((e) => e.result === "loss").length,
      halved: counted.filter((e) => e.result === "halved").length,
      record: {
        wins: all.filter((e) => e.result === "win").length,
        losses: all.filter((e) => e.result === "loss").length,
        halved: all.filter((e) => e.result === "halved").length,
      },
      lastWinAt: wins.length ? (wins[wins.length - 1] as Entry).at : null,
      lastMatchAt: last === undefined ? null : new Date(last).toISOString(),
      qualified,
      hidden,
      resetAt: resetAt.get(username) ?? null,
      tieUnresolved: false,
      breakdown: counted.map(({ seq: _s, atMs: _a, ...pub }) => pub),
    });
  }

  // ---- Rank ---------------------------------------------------------------
  const byName = new Map(standings.map((s) => [s.username, s]));
  const h2h = (a: PlayerStanding, b: PlayerStanding) => {
    const winsOver = (x: PlayerStanding, y: string) =>
      x.breakdown.filter((e) => e.result === "win" && e.opponents.includes(y)).length;
    return winsOver(a, b.username) - winsOver(b, a.username);
  };
  const compare = (a: PlayerStanding, b: PlayerStanding): number => {
    if (b.points !== a.points) return b.points - a.points;
    for (const t of config.rankings.tiebreakers) {
      let d = 0;
      if (t === "wins") d = b.wins - a.wins;
      else if (t === "head_to_head") d = -h2h(a, b);
      else d = Date.parse(b.lastWinAt ?? "1970-01-01T00:00:00Z") - Date.parse(a.lastWinAt ?? "1970-01-01T00:00:00Z");
      if (d !== 0) return d;
    }
    return 0;
  };
  const full = (a: PlayerStanding, b: PlayerStanding) =>
    compare(a, b) || (a.username < b.username ? -1 : a.username > b.username ? 1 : 0);

  const isRanked = (s: PlayerStanding) => !s.hidden && s.qualified && s.lastMatchAt !== null;
  const ranked = standings.filter(isRanked).sort(full);
  ranked.forEach((s, i) => {
    s.rank = i + 1;
    const next = ranked[i + 1];
    if (next && compare(s, next) === 0) {
      s.tieUnresolved = true;
      byName.get(next.username)!.tieUnresolved = true;
    }
  });
  const unranked = standings.filter((s) => !isRanked(s)).sort(full);

  return {
    asOf: input.asOf,
    players: [...ranked, ...unranked],
    holders: Object.fromEntries(holders),
    reigns,
    warnings,
  };
}

/** The daily snapshot the upset and anti-tanking rules read back later. */
export function toRankSnapshot(standings: Standings): RankSnapshot {
  const ranks: Record<string, number> = {};
  for (const p of standings.players) if (p.rank !== null) ranks[p.username] = p.rank;
  return { takenAt: standings.asOf, ranks };
}
