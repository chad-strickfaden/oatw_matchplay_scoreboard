import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { describe, expect, it } from "vitest";
import { openDb } from "./client";
import { getBoard } from "./queries";
import { seedIfEmpty } from "./seedLib";

function freshDb() {
  const db = openDb(":memory:");
  migrate(db, { migrationsFolder: "./drizzle" });
  return db;
}

describe("seed + board", () => {
  it("seeds Banana Republic champions and leaves other belts vacant", () => {
    const db = freshDb();
    seedIfEmpty(db);
    const board = getBoard(db, new Date("2026-12-10T00:00:00Z"));
    const by = Object.fromEntries(board.map((c) => [c.beltId, c]));
    expect(by.world?.holders.map((h) => h.username)).toEqual(["wreckhockey"]);
    expect(by.tag_best_ball?.holders.map((h) => h.username).sort()).toEqual(["AZacOfAllTrades", "wreckhockey"]);
    expect(by.secondary?.vacant).toBe(true);
    expect(by.open?.vacant).toBe(true);
    expect(by.tag_alt_shot?.vacant).toBe(true);
    expect(by.world?.daysHeld).toBe(9);
  });

  it("is idempotent and never rewrites title history", () => {
    const db = freshDb();
    seedIfEmpty(db);
    expect(seedIfEmpty(db)).toMatch(/title history untouched/);
    expect(getBoard(db).filter((c) => !c.vacant)).toHaveLength(2);
  });
});
