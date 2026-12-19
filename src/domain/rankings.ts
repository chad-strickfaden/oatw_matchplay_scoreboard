import { REGIONS, isRegion } from "@/config/regions";
import { BELT_PRESETS, type Region, type RulesConfig } from "@/config/rules";
import type { PlayerStanding, PointEntry, PointKind, Standings } from "@/engine/types";

const LINE_LABELS: Record<PointKind, string> = {
  base: "Result",
  upset: "Upset bonus",
  belt_won: "Belt won",
  defense: "Title defense",
  long_shot_loss: "Long-shot loss",
  cross_region: "Cross-region",
  dual_multiplier: "Dual multiplier",
  loss_cap: "Monthly loss cap",
};

const ZERO_REASONS = {
  repeat_opponent: "No points: repeat opponent limit",
  stripped: "No points: belt stripped for a missed defense",
} as const;

/** 3, 1.5, -1; averages get up to two decimals. */
export function formatPoints(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

export interface BreakdownLine {
  label: string;
  points: number;
}

export interface BreakdownRow {
  matchId: string;
  at: string;
  result: "win" | "loss" | "halved";
  opponents: string[];
  lines: BreakdownLine[];
  total: number;
  note: string | null;
}

export interface RankingRow {
  /** League-wide rank. Stays the same when a region filter is on. Null if not ranked. */
  rank: number | null;
  username: string;
  displayName: string;
  region: Region | null;
  regionLabel: string | null;
  points: number;
  matches: number;
  /** "W-L-H" */
  record: string;
  secondaryEligible: boolean;
  tieUnresolved: boolean;
  /** Why the player has no rank, when they don't. */
  notRankedReason: "dormant" | "below_minimum" | "no_matches" | null;
  resetAt: string | null;
  breakdown: BreakdownRow[];
}

export interface RankingsView {
  asOf: string;
  /** The active filter, or null for everyone. */
  region: Region | null;
  filters: { id: Region | null; label: string; count: number }[];
  ranked: RankingRow[];
  notRanked: RankingRow[];
  /** One plain sentence about how points count right now. */
  countingNote: string;
  resetNote: string;
  secondaryNote: string;
}

type Config = Pick<RulesConfig, "counting" | "resets" | "secondaryEligibleRanks"> & Partial<Pick<RulesConfig, "beltPreset">>;

export function countingNote(config: Pick<RulesConfig, "counting">): string {
  const c = config.counting;
  switch (c.mode) {
    case "expire":
      return `Every match counts, and its points age off after ${c.expireMonths} months.`;
    case "best_n":
      return `Each player's best ${c.bestN} matches count.`;
    case "last_n":
      return `Only each player's last ${c.lastN} matches count.`;
    case "per_match_min":
      return `Ranked by average points per match. ${c.minMatches} matches are needed to be ranked.`;
  }
}

function resetNote(config: Pick<RulesConfig, "resets">): string {
  switch (config.resets) {
    case "world_secondary": return "Losing the World or Secondary belt resets that player's points to zero.";
    case "every_belt": return "Losing any belt resets that player's points to zero.";
    case "none": return "Losing a belt does not reset points.";
  }
}

function breakdownRows(entries: PointEntry[], name: (u: string) => string): BreakdownRow[] {
  return [...entries].reverse().map((e) => ({
    matchId: e.matchId,
    at: e.at,
    result: e.result,
    opponents: e.opponents.map(name),
    lines: e.lines.map((l) => ({ label: LINE_LABELS[l.kind], points: l.points })),
    total: e.total,
    note: e.zeroedBy ? ZERO_REASONS[e.zeroedBy] : null,
  }));
}

/**
 * Turns engine standings into what the page shows. `regionParam` is the raw query value; anything
 * that is not a known region means "everyone".
 */
export function buildRankingsView(args: {
  standings: Standings;
  displayNames: ReadonlyMap<string, string>;
  config: Config;
  regionParam?: string | null;
}): RankingsView {
  const { standings, config } = args;
  const region = isRegion(args.regionParam) ? args.regionParam : null;
  const name = (u: string) => args.displayNames.get(u) ?? u;
  const { from, to } = config.secondaryEligibleRanks;
  // The Secondary highlight only means something while that belt is in play.
  const secondaryInPlay = config.beltPreset === undefined || BELT_PRESETS[config.beltPreset].includes("secondary");

  // Someone who has never played is not ranked yet; a player whose points were reset still is.
  const neverPlayed = (p: PlayerStanding) => p.lastMatchAt === null;
  const toRow = (p: PlayerStanding): RankingRow => {
    const rank = neverPlayed(p) ? null : p.rank;
    return {
    rank,
    username: p.username,
    displayName: name(p.username),
    region: p.region,
    regionLabel: p.region ? REGIONS[p.region].label : null,
    points: p.points,
    matches: p.matches,
    record: `${p.record.wins}-${p.record.losses}-${p.record.halved}`,
    secondaryEligible: secondaryInPlay && rank !== null && rank >= from && rank <= to,
    tieUnresolved: rank !== null && p.tieUnresolved,
    notRankedReason: rank !== null ? null : neverPlayed(p) ? "no_matches" : p.hidden ? "dormant" : "below_minimum",
    resetAt: p.resetAt,
    breakdown: breakdownRows(p.breakdown, name),
    };
  };

  const all = standings.players.map(toRow);
  const shown = region ? all.filter((r) => r.region === region) : all;

  const counts = new Map<Region, number>();
  for (const r of all) if (r.region) counts.set(r.region, (counts.get(r.region) ?? 0) + 1);

  return {
    asOf: standings.asOf,
    region,
    filters: [
      { id: null, label: "All", count: all.length },
      ...(Object.keys(REGIONS) as Region[]).map((id) => ({
        id, label: REGIONS[id].label, count: counts.get(id) ?? 0,
      })),
    ],
    ranked: shown.filter((r) => r.rank !== null),
    notRanked: shown.filter((r) => r.rank === null),
    countingNote: countingNote(config),
    resetNote: resetNote(config),
    secondaryNote: secondaryInPlay ? `Ranks ${from} to ${to} are eligible for the Secondary belt.` : "",
  };
}
