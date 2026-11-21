import type { BeltId, Region, RulesConfig } from "@/config/rules";

export type Format = "singles" | "tag" | "dual";

export interface EngineMatch {
  id: string;
  /** When the round was played (UTC ISO). Drives aging, windows and caps. */
  playedAt: string;
  /** When all players confirmed (UTC ISO). Null = not confirmed, scores nothing. Drives rank lookups. */
  confirmedAt: string | null;
  format: Format;
  /** Usernames per side: one player for singles, two for tag and dual. */
  sides: [string[], string[]];
  result: "side0" | "side1" | "halved";
  /** Set when a belt was on the line. The engine works out who the defender is from belt state. */
  title?: { belt: BeltId };
  /**
   * forfeit: ordinary result by forfeit.
   * missed_defense: the champ missed a World defense (scored per config.missedDefense).
   */
  forfeit?: "forfeit" | "missed_defense";
  voided?: boolean;
}

/** A belt vacated voluntarily. Counts as a title loss for the holders. */
export interface Vacate {
  id: string;
  at: string;
  belt: BeltId;
  players: string[];
}

export interface PlayerInfo {
  username: string;
  region: Region | null;
}

export interface BeltHolding {
  belt: BeltId;
  holders: string[];
}

/** Rankings as they stood at a moment (stored daily). Rank 1 is best. */
export interface RankSnapshot {
  takenAt: string;
  ranks: Record<string, number>;
}

export interface EngineInput {
  config: RulesConfig;
  /** Standings are computed as of this instant (UTC ISO). Anything later is ignored. */
  asOf: string;
  players: PlayerInfo[];
  matches: EngineMatch[];
  vacates?: Vacate[];
  /** Who holds each belt before the first match (the starting champions). */
  initialHolders?: BeltHolding[];
  rankSnapshots?: RankSnapshot[];
}

export type PointKind =
  | "base"
  | "upset"
  | "belt_won"
  | "defense"
  | "long_shot_loss"
  | "cross_region"
  | "dual_multiplier"
  | "loss_cap";

export interface PointLine {
  kind: PointKind;
  points: number;
}

export interface PointEntry {
  matchId: string;
  /** playedAt */
  at: string;
  result: "win" | "loss" | "halved";
  opponents: string[];
  lines: PointLine[];
  total: number;
  /** Why the match scored nothing, when it did not. */
  zeroedBy?: "repeat_opponent" | "stripped";
}

export interface PlayerStanding {
  username: string;
  region: Region | null;
  /** 1-based. Null when hidden (dormant) or unqualified (below the match minimum). */
  rank: number | null;
  /** The number the table is sorted by: total points, or the average in per_match_min mode. */
  points: number;
  totalPoints: number;
  matches: number;
  wins: number;
  losses: number;
  halved: number;
  lastWinAt: string | null;
  lastMatchAt: string | null;
  qualified: boolean;
  hidden: boolean;
  /** Latest reset that applied to this player, if any. */
  resetAt: string | null;
  /** Still tied after every tiebreaker (order falls back to username). */
  tieUnresolved: boolean;
  /** The matches that count toward `points`, oldest first. */
  breakdown: PointEntry[];
}

export interface Standings {
  asOf: string;
  /** Ranked players first (by rank), then unranked ones. */
  players: PlayerStanding[];
  /** Belt holders after replaying all history. */
  holders: Record<string, string[]>;
  /** Data problems found while replaying (for example a title match against the wrong holder). */
  warnings: string[];
}
