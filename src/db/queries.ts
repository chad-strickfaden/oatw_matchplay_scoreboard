import { and, asc, eq, isNull } from "drizzle-orm";
import { activeBelts, rules, type BeltId } from "@/config/rules";
import { buildBeltCard, type BeltCard } from "@/domain/board";
import type { Db } from "./client";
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
