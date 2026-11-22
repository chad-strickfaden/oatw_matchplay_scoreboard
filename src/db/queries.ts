import { asc } from "drizzle-orm";
import { activeBelts, rules, type BeltId } from "@/config/rules";
import { buildBeltCard, type BeltCard } from "@/domain/board";
import { buildRankingsView, type RankingsView } from "@/domain/rankings";
import type { Db } from "./client";
import { getStandings } from "./engineData";
import { belts, players } from "./schema";

/**
 * The belt board. Holders, reign start and defenses come from replaying confirmed matches (the
 * same replay the rankings use), so a confirmed, voided or edited result moves a belt on its own.
 */
export function getBoard(db: Db, now = new Date()): BeltCard[] {
  const active = new Set<string>(activeBelts());
  const allBelts = db.select().from(belts).orderBy(asc(belts.sortOrder)).all();
  const standings = getStandings(db, { asOf: now.toISOString() });
  const displayNames = new Map(db.select().from(players).all().map((p) => [p.username, p.displayName]));

  return allBelts
    .filter((b) => active.has(b.id))
    .map((b) => {
      const reign = standings.reigns.find((r) => r.belt === b.id && r.endedAt === null);
      return buildBeltCard(
        { id: b.id as BeltId, name: b.name },
        reign
          ? {
              startedAt: reign.startedAt,
              defenses: reign.defenses,
              lastDefenseAt: reign.lastDefenseAt,
              holders: reign.holders.map((username) => ({ username, displayName: displayNames.get(username) ?? username })),
            }
          : null,
        now,
        rules,
      );
    });
}

/** Who holds each belt in play right now. A belt that is vacant has no entry. */
export function getBeltHolders(db: Db, now = new Date()): Record<string, string[] | undefined> {
  const { holders } = getStandings(db, { asOf: now.toISOString() });
  return Object.fromEntries(activeBelts().map((b) => [b, holders[b]]));
}

/** Rankings as of `now`, ready for the page. Recomputed from match history on every call. */
export function getRankings(db: Db, opts: { now?: Date; regionParam?: string | null } = {}): RankingsView {
  const asOf = (opts.now ?? new Date()).toISOString();
  const standings = getStandings(db, { asOf });
  const displayNames = new Map(
    db.select({ u: players.username, n: players.displayName }).from(players).all().map((r) => [r.u, r.n]),
  );
  return buildRankingsView({ standings, displayNames, config: rules, regionParam: opts.regionParam });
}
