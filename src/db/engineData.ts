import { rules, type BeltId, type Region, type RulesConfig } from "@/config/rules";
import { startingChampionOptions } from "@/config/seedData";
import { computeStandings } from "@/engine/points";
import type {
  EngineInput, EngineMatch, Format, RankSnapshot, Standings, Vacate,
} from "@/engine/types";
import type { Db } from "./client";
import { matchPlayers, matches, players, rankSnapshots, vacatePlayers, vacates } from "./schema";

const REGIONS = new Set<string>(["northeast", "southwest", "central", "northwest", "southeast"]);

function group<T, K>(rows: T[], key: (r: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const r of rows) out.set(key(r), [...(out.get(key(r)) ?? []), r]);
  return out;
}

/**
 * Turns database rows into engine input. Under config.requireChallenge a match counts only if it
 * has a Discourse challenge or is a Commissioner-entered missed defense. Unconfirmed and voided
 * matches are passed through; the engine ignores them.
 */
export function loadEngineInput(
  db: Db,
  opts: { asOf: string; config?: RulesConfig },
): EngineInput {
  const config = opts.config ?? rules;

  // Sign-ups that were never approved have no matches and are not ranked.
  const playerRows = db.select().from(players).all().filter((p) => p.status === "approved" || p.status === "inactive");
  const byMatch = group(db.select().from(matchPlayers).all(), (r) => r.matchId);

  const engineMatches: EngineMatch[] = [];
  for (const m of db.select().from(matches).all()) {
    if (config.requireChallenge && m.challengeId === null && m.forfeit !== "missed_defense") continue;
    const rows = byMatch.get(m.id) ?? [];
    const side = (n: number) => rows.filter((r) => r.side === n).map((r) => r.username).sort();
    engineMatches.push({
      id: String(m.id),
      playedAt: m.playedAt,
      confirmedAt: m.confirmedAt,
      format: m.format as Format,
      sides: [side(0), side(1)],
      result: m.result as EngineMatch["result"],
      title: m.beltId ? { belt: m.beltId as BeltId } : undefined,
      forfeit: (m.forfeit as EngineMatch["forfeit"]) ?? undefined,
      voided: m.voidedAt !== null,
    });
  }

  const vacatePlayersBy = group(db.select().from(vacatePlayers).all(), (r) => r.vacateId);
  const engineVacates: Vacate[] = db.select().from(vacates).all().map((v) => ({
    id: String(v.id),
    at: v.at,
    belt: v.beltId as BeltId,
    players: (vacatePlayersBy.get(v.id) ?? []).map((r) => r.username),
  }));

  const snapRows = group(db.select().from(rankSnapshots).all(), (r) => r.takenAt);
  const snapshots: RankSnapshot[] = [...snapRows].map(([takenAt, rows]) => ({
    takenAt,
    ranks: Object.fromEntries(rows.map((r) => [r.username, r.rank])),
  }));

  return {
    config,
    asOf: opts.asOf,
    players: playerRows.map((p) => ({
      username: p.username,
      region: p.region && REGIONS.has(p.region) ? (p.region as Region) : null,
    })),
    matches: engineMatches,
    vacates: engineVacates,
    initialHolders: startingChampionOptions[config.startingChampions].map((c) => ({
      belt: c.beltId,
      holders: c.holders,
      note: c.wonHow,
    })),
    initialHoldersSince: config.startingChampionsSince,
    rankSnapshots: snapshots,
  };
}

export function getStandings(db: Db, opts: { asOf: string; config?: RulesConfig }): Standings {
  return computeStandings(loadEngineInput(db, opts));
}

/** Stores the day's rankings (replaces any snapshot for the same instant). */
export function saveRankSnapshot(db: Db, snapshot: RankSnapshot) {
  db.transaction((tx) => {
    for (const [username, rank] of Object.entries(snapshot.ranks)) {
      tx.insert(rankSnapshots)
        .values({ takenAt: snapshot.takenAt, username, rank })
        .onConflictDoUpdate({ target: [rankSnapshots.takenAt, rankSnapshots.username], set: { rank } })
        .run();
    }
  });
}

