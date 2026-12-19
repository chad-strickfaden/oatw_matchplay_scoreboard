import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { beforeEach, describe, expect, it } from "vitest";
import { openDb, type Db } from "./client";
import { RuleError } from "./matches";
import { getOwnProfile, setOwnProfile } from "./profile";
import { seedIfEmpty } from "./seedLib";

let db: Db;
beforeEach(() => {
  db = openDb(":memory:");
  migrate(db, { migrationsFolder: "./drizzle" });
  seedIfEmpty(db);
});

describe("a player's own profile", () => {
  it("starts with no mode and no email", () => {
    expect(getOwnProfile(db, "methridge")).toEqual({ theme: null, email: "" });
  });

  it("saves the mode, and null goes back to following the device", () => {
    setOwnProfile(db, { username: "methridge", theme: "dark" });
    expect(getOwnProfile(db, "methridge")?.theme).toBe("dark");
    setOwnProfile(db, { username: "methridge", theme: null });
    expect(getOwnProfile(db, "methridge")?.theme).toBeNull();
    expect(() => setOwnProfile(db, { username: "methridge", theme: "neon" as never })).toThrow(RuleError);
  });

  it("saves a trimmed email, clears it when blank, and leaves the mode alone", () => {
    setOwnProfile(db, { username: "methridge", theme: "light" });
    setOwnProfile(db, { username: "methridge", email: "  m@example.com " });
    expect(getOwnProfile(db, "methridge")).toEqual({ theme: "light", email: "m@example.com" });
    setOwnProfile(db, { username: "methridge", email: "" });
    expect(getOwnProfile(db, "methridge")?.email).toBe("");
  });

  it("refuses a bad email and an unknown player", () => {
    for (const bad of ["nope", "a@b", "a b@c.com", "@c.com"]) {
      expect(() => setOwnProfile(db, { username: "methridge", email: bad })).toThrow(RuleError);
    }
    expect(() => setOwnProfile(db, { username: "nobody", email: "a@b.com" })).toThrow(RuleError);
  });
});
