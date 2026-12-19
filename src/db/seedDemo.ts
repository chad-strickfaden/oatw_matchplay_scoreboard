import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { rules } from "@/config/rules";
import { saveScorecard } from "@/storage/scorecards";
import { openDb } from "./client";
import { seedDemo } from "./seedDemoLib";
import { seedIfEmpty } from "./seedLib";

/**
 * Fills an empty database with two invented seasons. Run it with the same OATW_DB_PATH and
 * OATW_STARTING_SINCE as the server that will show it:
 *
 *   OATW_DB_PATH=~/oatw-demo/demo.db OATW_STARTING_SINCE=2024-12-01T05:00:00Z npm run db:demo
 */
if (!process.env.OATW_STARTING_SINCE) {
  console.error("Set OATW_STARTING_SINCE to the first day of the demo (two seasons back), e.g. 2024-12-01T05:00:00Z");
  process.exit(1);
}

// A 1x1 PNG stands in for every title-match scorecard.
const PIXEL = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

const db = openDb();
migrate(db, { migrationsFolder: process.env.OATW_MIGRATIONS ?? "./drizzle" });
seedIfEmpty(db);
console.log(seedDemo(db, {
  start: rules.startingChampionsSince,
  end: new Date().toISOString(),
  scorecardPath: saveScorecard(new Uint8Array(PIXEL)),
}));
