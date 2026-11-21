import type { BeltId, Region, RulesConfig } from "@/config/rules";

/** One past World defense, oldest first. */
export interface DefenseRecord {
  challengerRegion: Region | null;
}

const isRoad = (challenger: Region | null, champ: Region | null) =>
  challenger !== null && champ !== null && challenger !== champ;

/**
 * Road defense quota: at least `minRoad` of every `perDefenses` World defenses must be against
 * a challenger from a different home region. The upcoming defense must be a road one when the
 * previous `perDefenses - 1` defenses did not already meet the quota.
 */
export function mustDefendOnRoad(
  history: readonly DefenseRecord[],
  champRegion: Region | null,
  config: Pick<RulesConfig, "roadDefense">,
): boolean {
  const { enabled, minRoad, perDefenses } = config.roadDefense;
  if (!enabled) return false;
  const k = perDefenses - 1;
  if (history.length < k) return false;
  const road = history.slice(history.length - k).filter((d) => isRoad(d.challengerRegion, champRegion)).length;
  return road < minRoad;
}

export interface Candidate {
  username: string;
  region: Region | null;
}

export interface ContenderPick {
  contender: Candidate;
  reason: "selected" | "road_quota" | "road_quota_unmet_no_candidate";
}

/**
 * Applies the quota to the contender chosen by the normal selection rule. If a road defense is
 * required and the contender is from the champ's region, the highest-ranked out-of-region player
 * gets the shot instead. `rankedCandidates` is best first and excludes the champ.
 */
export function applyRoadQuota(args: {
  champRegion: Region | null;
  contender: Candidate;
  rankedCandidates: readonly Candidate[];
  history: readonly DefenseRecord[];
  config: Pick<RulesConfig, "roadDefense">;
}): ContenderPick {
  const { champRegion, contender, rankedCandidates, history, config } = args;
  if (!mustDefendOnRoad(history, champRegion, config) || isRoad(contender.region, champRegion)) {
    return { contender, reason: "selected" };
  }
  const swap = rankedCandidates.find((c) => isRoad(c.region, champRegion));
  return swap
    ? { contender: swap, reason: "road_quota" }
    : { contender, reason: "road_quota_unmet_no_candidate" };
}

/** A title match, for the rematch rule. */
export interface TitleMatchRecord {
  belt: BeltId;
  at: string;
  challengers: string[];
  defenders: string[];
  winner: "challenger" | "defender" | "halved";
}

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join("\n") === [...b].sort().join("\n");

export interface Eligibility {
  eligible: boolean;
  reason?: string;
}

/**
 * Rematch rule: after losing a title challenge, a player can't challenge for that belt again
 * until at least one other challenger has had a title match against the winner.
 * Only the challenger's most recent challenge for the belt matters.
 */
export function canChallengeForBelt(args: {
  belt: BeltId;
  challengers: readonly string[];
  records: readonly TitleMatchRecord[];
  config: Pick<RulesConfig, "rematchRule">;
}): Eligibility {
  const { belt, challengers, config } = args;
  if (!config.rematchRule.enabled) return { eligible: true };

  const records = args.records
    .filter((r) => r.belt === belt)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  let lastIdx = -1;
  records.forEach((r, i) => {
    if (same(r.challengers, challengers)) lastIdx = i;
  });
  const last = records[lastIdx];
  if (!last || last.winner !== "defender") return { eligible: true };

  const cleared = records
    .slice(lastIdx + 1)
    .some((r) => same(r.defenders, last.defenders) && !same(r.challengers, challengers));
  return cleared
    ? { eligible: true }
    : {
        eligible: false,
        reason: `Lost the last ${belt} challenge to ${last.defenders.join(" + ")}; another challenger must face them first.`,
      };
}
