import { and, asc, eq, isNull } from "drizzle-orm";
import { activeBelts, rules, type BeltId } from "@/config/rules";
import { buildBeltCard, type BeltCard } from "@/domain/board";
import { buildRankingsView, type RankingsView } from "@/domain/rankings";
import type { Db } from "./client";
import { getStandings } from "./engineData";
import { belts, players, reignHolders, reigns } from "./schema";

export function getBoard(db: Db, now = new Date()): BeltCard[] {
  const active = new Set<string>(activeBelts());
  const allBelts = db.select().from(belts).orderBy(asc(belts.sortOrder)).all();

  return allBelts
    .filter((b) => active.has(b.id))
    .map((b) => {
      const reign = db
        .select()
        .from(reigns)
        .where(and(eq(reigns.beltId, b.id), isNull(reigns.endedAt)))
        .get();
      const holders = reign
        ? db
            .select({ username: players.username, displayName: players.displayName })
            .from(reignHolders)
            .innerJoin(players, eq(players.username, reignHolders.username))
            .where(eq(reignHolders.reignId, reign.id))
            .all()
        : [];
      return buildBeltCard(
        { id: b.id as BeltId, name: b.name },
        reign ? { startedAt: reign.startedAt, defenses: reign.defenses, holders } : null,
        now,
        rules,
      );
    });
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
