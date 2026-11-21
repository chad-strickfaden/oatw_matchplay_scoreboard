import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import * as schema from "./schema";
import { seedIfEmpty } from "./seedLib";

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
    g.__oatwDb = db;
  }
  return g.__oatwDb;
}

/** A transaction handle, for helpers that run inside db.transaction. */
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbLike = Db | Tx;
