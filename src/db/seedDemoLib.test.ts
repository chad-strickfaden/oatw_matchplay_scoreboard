import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { describe, expect, it } from "vitest";
import { demoPlayers } from "@/config/demoData";
import { openDb } from "./client";
import { getStandings } from "./engineData";
import { listPostedResults } from "./reporting";
import { matches } from "./schema";
import { seedDemo } from "./seedDemoLib";
import { seedIfEmpty } from "./seedLib";

const opts = { start: "2024-12-01T05:00:00Z", end: "2026-12-19T15:00:00Z", scorecardPath: "demo.png" };
const fresh = () => {
  const db = openDb(":memory:");
  migrate(db, { migrationsFolder: "./drizzle" });
  seedIfEmpty(db);
  return db;
};

describe("demo data", () => {
  it("builds two seasons that replay cleanly, the same way every time", () => {
    const [a, b] = [fresh(), fresh()];
    expect(seedDemo(a, opts)).toBe(seedDemo(b, opts));
    const s = getStandings(a, { asOf: opts.end });
    expect(s.warnings).toEqual([]);
    expect(s.holders.world).toHaveLength(1);
    expect(s.holders.tag).toHaveLength(2);
    expect(s.players.filter((p) => p.rank !== null).length).toBeGreaterThan(20);
    expect(s.players.every((p) => p.rank === null || demoPlayers.includes(p.username))).toBe(true);
    const rows = a.select().from(matches).all();
    expect(rows.length).toBeGreaterThan(250);
    // Winter is slow: far fewer matches in January than in July.
    const inMonth = (m: number) => rows.filter((r) => new Date(r.playedAt).getUTCMonth() === m).length;
    expect(inMonth(0) * 4).toBeLessThan(inMonth(6));
    expect(listPostedResults(a, { disputedOnly: true })).toHaveLength(1);
  });

  it("refuses a database that already has matches", () => {
    const db = fresh();
    seedDemo(db, opts);
    expect(() => seedDemo(db, opts)).toThrow(/already has matches/);
  });
});
