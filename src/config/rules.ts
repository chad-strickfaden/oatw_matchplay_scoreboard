/**
 * The single rules config. Every rule marked [CONFIG] in AGENTS.md lives here,
 * never hard-coded in logic. A rule change is an edit to this file, a bump of
 * `version`, an entry in rules.CHANGELOG.md and a test update.
 *
 * Only the settings the belt board needs exist so far. The points engine
 * will add its own sections (points table, counting, resets, anti-gaming).
 */

export type BeltId =
  | "world"
  | "secondary"
  | "open"
  | "tag_best_ball"
  | "tag_alt_shot";

export type BeltPreset = "world_only" | "world_tag" | "world_secondary_tag" | "full";

export const BELT_PRESETS: Record<BeltPreset, readonly BeltId[]> = {
  world_only: ["world"],
  world_tag: ["world", "tag_best_ball", "tag_alt_shot"],
  world_secondary_tag: ["world", "secondary", "tag_best_ball", "tag_alt_shot"],
  full: ["world", "secondary", "open", "tag_best_ball", "tag_alt_shot"],
};

export type StartingChampions = "banana_republic" | "last_bracket_champ";

export type Region = "northeast" | "southwest" | "central" | "northwest" | "southeast";

export type PointsPreset = "upset_bonuses" | "king_of_the_mountain" | "classic";

/** One table drives scoring. Options are presets of this table; unused features are 0 / null. */
export interface PointsTable {
  win: number;
  halved: number;
  loss: number;
  /** +1 upset bonus per this many ranking spots the opponent is above the winner. Null disables. */
  upsetPerSpots: number | null;
  upsetCap: number;
  beltWon: number;
  defense: number;
  /** Added (use a negative number) when losing to someone more than longShotSpots above you. */
  longShotLoss: number;
  longShotSpots: number;
  crossRegion: number;
  /** Replaces `win` when the opponent holds a champ belt. Null disables. */
  beatChamp: number | null;
  /** Replaces `win` (and beatChamp) when the winner holds a champ belt. Null disables. */
  winAsChamp: number | null;
}

export const POINTS_PRESETS: Record<PointsPreset, PointsTable> = {
  // Option A (draft default)
  upset_bonuses: {
    win: 3, halved: 1.5, loss: 1,
    upsetPerSpots: 5, upsetCap: 3,
    beltWon: 3, defense: 2,
    longShotLoss: -1, longShotSpots: 10,
    crossRegion: 1,
    beatChamp: null, winAsChamp: null,
  },
  // Option B: loss/tie 1, win 2, beat a champ 3, win as champ 4
  king_of_the_mountain: {
    win: 2, halved: 1, loss: 1,
    upsetPerSpots: null, upsetCap: 0,
    beltWon: 0, defense: 0,
    longShotLoss: 0, longShotSpots: 10,
    crossRegion: 0,
    beatChamp: 3, winAsChamp: 4,
  },
  // Option C: win 2, tie 1, loss 0
  classic: {
    win: 2, halved: 1, loss: 0,
    upsetPerSpots: null, upsetCap: 0,
    beltWon: 0, defense: 0,
    longShotLoss: 0, longShotSpots: 10,
    crossRegion: 0,
    beatChamp: null, winAsChamp: null,
  },
};

export type CountingMode = "expire" | "best_n" | "per_match_min" | "last_n";
export type ResetMode = "world_secondary" | "every_belt" | "none";
/** free_extension_then_loss is a scheduling decision; the engine scores it as a loss. */
export type MissedDefense = "loss" | "strip" | "free_extension_then_loss";
export type Tiebreaker = "wins" | "head_to_head" | "most_recent_win";

export interface RulesConfig {
  version: number;
  beltPreset: BeltPreset;
  startingChampions: StartingChampions;
  /** When the starting champions' reigns begin (UTC ISO). Placeholder until the poll closes. */
  startingChampionsSince: string;
  worldDefense: {
    /** Days between required World title defenses. */
    windowDays: number;
    /** Weather extension granted in chunks, capped per window. */
    extensionChunkDays: number;
    extensionCapDays: number;
  };

  pointsPreset: PointsPreset;
  pointsOverrides?: Partial<PointsTable>;
  /** Multiplier on every point in a Dual challenge (2 vs 2). */
  dualMultiplier: number;
  /** Holding any of these makes you "a champ" for the King of the Mountain preset. */
  champBelts: BeltId[];
  /** Belts whose wins never pay the +beltWon bonus. */
  beltBonusExcludedBelts: BeltId[];
  /** Belts whose successful defenses pay the +defense bonus. */
  defenseBonusBelts: BeltId[];
  /** A halved title match where the champ retains counts as a successful defense. */
  halvedTitleCountsAsDefense: boolean;
  missedDefense: MissedDefense;

  counting: {
    mode: CountingMode;
    /** expire: points older than this many months stop counting (gone at exactly N months). */
    expireMonths: number;
    /** best_n: only the N highest match scores count. */
    bestN: number;
    /** per_match_min: rank by average points per match; need this many matches to qualify. */
    minMatches: number;
    /** last_n: only the most recent N matches count. */
    lastN: number;
  };
  resets: ResetMode;
  antiGaming: {
    repeatOpponent: { limit: number; windowDays: number };
    /** Loss points are capped per player per calendar month (America/New_York). */
    monthlyLossCap: number;
    /** Upset bonus uses the winner's best rank within this many days before confirmation. */
    rankLookbackDays: number;
    /** Declining this many posted challenges within the window means the next must be accepted. */
    duckingLimit: { declines: number; windowDays: number };
  };
  rankings: {
    tiebreakers: Tiebreaker[];
    dormant: { mode: "none" | "hidden"; hiddenAfterDays: number };
  };
  roadDefense: { enabled: boolean; minRoad: number; perDefenses: number };
  rematchRule: { enabled: boolean };
  /** Players ranked within this range (inclusive) can hold the Secondary belt. */
  secondaryEligibleRanks: { from: number; to: number };
}

export const rules: RulesConfig = {
  version: 4,
  beltPreset: "full",
  startingChampions: "banana_republic",
  // Poll closes Sun Nov 29, 2026 11:59 PM ET (= 04:59 UTC Nov 30). Placeholder.
  startingChampionsSince: "2026-11-30T04:59:00Z",
  worldDefense: {
    windowDays: 30,
    extensionChunkDays: 7,
    extensionCapDays: 21,
  },
  pointsPreset: "upset_bonuses",
  dualMultiplier: 1.5,
  champBelts: ["world"],
  beltBonusExcludedBelts: ["open"],
  defenseBonusBelts: ["world", "secondary", "tag_best_ball", "tag_alt_shot"],
  halvedTitleCountsAsDefense: true,
  missedDefense: "loss",
  counting: { mode: "expire", expireMonths: 10, bestN: 12, minMatches: 6, lastN: 10 },
  resets: "world_secondary",
  antiGaming: {
    repeatOpponent: { limit: 2, windowDays: 90 },
    monthlyLossCap: 4,
    rankLookbackDays: 60,
    duckingLimit: { declines: 3, windowDays: 30 },
  },
  rankings: {
    tiebreakers: ["wins", "head_to_head", "most_recent_win"],
    dormant: { mode: "none", hiddenAfterDays: 90 },
  },
  roadDefense: { enabled: true, minRoad: 1, perDefenses: 3 },
  rematchRule: { enabled: true },
  secondaryEligibleRanks: { from: 2, to: 10 },
};

export function resolvePointsTable(config: RulesConfig = rules): PointsTable {
  return { ...POINTS_PRESETS[config.pointsPreset], ...config.pointsOverrides };
}

/** Belts whose loss wipes the holder's points. */
export function resetBelts(config: RulesConfig = rules): readonly BeltId[] {
  if (config.resets === "none") return [];
  if (config.resets === "every_belt") return BELT_PRESETS.full;
  return ["world", "secondary"];
}

export function activeBelts(config: RulesConfig = rules): readonly BeltId[] {
  return BELT_PRESETS[config.beltPreset];
}
