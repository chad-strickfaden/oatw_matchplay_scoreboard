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
}

export const rules: RulesConfig = {
  version: 1,
  beltPreset: "full",
  startingChampions: "banana_republic",
  // Poll closes Sun Nov 29, 2026 11:59 PM ET (= 04:59 UTC Nov 30). Placeholder.
  startingChampionsSince: "2026-11-30T04:59:00Z",
  worldDefense: {
    windowDays: 30,
    extensionChunkDays: 7,
    extensionCapDays: 21,
  },
};

export function activeBelts(config: RulesConfig = rules): readonly BeltId[] {
  return BELT_PRESETS[config.beltPreset];
}
