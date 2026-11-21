import { count } from "drizzle-orm";
import { rules } from "@/config/rules";
import { seedBelts, seedPlayers, startingChampionOptions } from "@/config/seedData";
import type { Db } from "./client";
import { belts, players, reignHolders, reigns } from "./schema";

/** Idempotent. Never touches title history once any reign exists. */
export function seedIfEmpty(db: Db): string {
  return db.transaction((tx) => {
    for (const p of seedPlayers) tx.insert(players).values(p).onConflictDoNothing().run();
    for (const b of seedBelts) tx.insert(belts).values(b).onConflictDoNothing().run();

    const existing = tx.select({ n: count() }).from(reigns).get()?.n ?? 0;
    if (existing > 0) return `reigns already exist (${existing}); title history untouched`;

    for (const c of startingChampionOptions[rules.startingChampions]) {
      const reign = tx
        .insert(reigns)
        .values({ beltId: c.beltId, startedAt: rules.startingChampionsSince, wonHow: c.wonHow })
        .returning({ id: reigns.id })
        .get();
      for (const username of c.holders) {
        tx.insert(reignHolders).values({ reignId: reign.id, username }).run();
      }
    }
    return `seeded starting champions: ${rules.startingChampions}`;
  });
}
