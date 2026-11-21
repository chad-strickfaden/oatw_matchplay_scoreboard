import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { openDb } from "./client";

migrate(openDb(), { migrationsFolder: "./drizzle" });
console.log("migrations applied");
