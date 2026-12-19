import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import * as schema from "./schema";
import { count } from "drizzle-orm";
import { loadAuthConfig } from "@/auth/config";
import { rules } from "@/config/rules";
import { saveScorecard } from "@/storage/scorecards";
import { seedDemo } from "./seedDemoLib";
import { seedIfEmpty } from "./seedLib";

// A 1x1 PNG stands in for every title-match scorecard in the demo.
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

/** On the demo site, an empty database gets the invented seasons. A database with matches is left alone. */
function seedDemoSite(db: Db) {
  if (!loadAuthConfig().demoPasscode) return;
  if ((db.select({ n: count() }).from(schema.matches).get()?.n ?? 0) > 0) return;
  // All or nothing: a seed that fails halfway must not leave matches behind, or the next start would skip it.
  const summary = db.transaction((tx) => seedDemo(tx as unknown as Db, {
    start: rules.startingChampionsSince,
    end: new Date().toISOString(),
    scorecardPath: saveScorecard(new Uint8Array(PIXEL)),
  }));
  console.log("[demo]", summary);
}

export function openDb(path = process.env.OATW_DB_PATH ?? "./data/oatw.db") {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const sqlite = new Database(path);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite, { schema });
}

export type Db = ReturnType<typeof openDb>;

/** Shared connection for the web app. Applies migrations and seeds on first use. */
export function getDb(): Db {
  const g = globalThis as { __oatwDb?: Db };
  if (!g.__oatwDb) {
    const db = openDb();
    migrate(db, { migrationsFolder: process.env.OATW_MIGRATIONS ?? "./drizzle" });
    seedIfEmpty(db);
    seedDemoSite(db);
    g.__oatwDb = db;
  }
  return g.__oatwDb;
}

/** A transaction handle, for helpers that run inside db.transaction. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbLike = Db | Tx;
