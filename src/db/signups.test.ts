import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { openDb, type Db } from "./client";
import { listActivePlayers } from "./commissioner";
import { getStandings } from "./engineData";
import { createChallenge, RuleError } from "./matches";
import { auditLog, players } from "./schema";
import { seedIfEmpty } from "./seedLib";
import { countPendingSignups, decideSignup, signUp } from "./signups";

const now = "2027-01-05T12:00:00Z";
let db: Db;
beforeEach(() => {
  db = openDb(":memory:");
  migrate(db, { migrationsFolder: "./drizzle" });
  seedIfEmpty(db);
});
const status = (u: string) => db.select().from(players).where(eq(players.username, u)).get()?.status;
const challenge = (a: string, b: string) => () =>
  createChallenge(db, { postedAt: now, format: "singles", side0: [a], side1: [b], createdBy: a, now });

describe("sign-ups", () => {
  it("makes a first login pending, and leaves known players alone", () => {
    expect(signUp(db, { username: "rookie", displayName: "Rookie", now })).toBe("pending");
    expect(signUp(db, { username: "Rookie", displayName: "Again", now })).toBe("pending");
    expect(countPendingSignups(db)).toBe(1);
    expect(signUp(db, { username: "methridge", displayName: "x", now })).toBe("approved");
    expect(status("methridge")).toBe("approved");
  });

  it("approves the Commissioner from the start", () => {
    db.delete(players).where(eq(players.username, "persistentlyoverpar")).run();
    expect(signUp(db, { username: "persistentlyoverpar", displayName: "S", now })).toBe("approved");
  });

  it("keeps a pending player out of matches, pickers and the rankings until approved", () => {
    signUp(db, { username: "rookie", displayName: "Rookie", now });
    expect(challenge("rookie", "methridge")).toThrow(/not an approved player/);
    expect(challenge("methridge", "rookie")).toThrow(/not an approved player/);
    expect(listActivePlayers(db).map((p) => p.username)).not.toContain("rookie");
    expect(getStandings(db, { asOf: now }).players.map((r) => r.username)).not.toContain("rookie");

    decideSignup(db, { username: "rookie", decision: "approve", paidNote: " Venmo 1/4 ", actor: "persistentlyoverpar", now });
    expect(status("rookie")).toBe("approved");
    expect(db.select().from(players).where(eq(players.username, "rookie")).get()?.paidNote).toBe("Venmo 1/4");
    expect(challenge("rookie", "methridge")).not.toThrow();
    expect(getStandings(db, { asOf: now }).players.map((r) => r.username)).toContain("rookie");
    expect(db.select().from(auditLog).all().filter((a) => a.action === "player_approve")).toHaveLength(1);
  });

  it("declines, and can approve after all", () => {
    signUp(db, { username: "rookie", displayName: "Rookie", now });
    decideSignup(db, { username: "rookie", decision: "decline", actor: "persistentlyoverpar", now });
    expect(status("rookie")).toBe("declined");
    expect(countPendingSignups(db)).toBe(0);
    decideSignup(db, { username: "rookie", decision: "approve", actor: "persistentlyoverpar", now });
    expect(status("rookie")).toBe("approved");
  });

  it("deactivates and reactivates a player, but not a belt holder or the Commissioner", () => {
    const decide = (username: string, decision: "deactivate" | "reactivate" | "approve", actor = "persistentlyoverpar") => () =>
      decideSignup(db, { username, decision, actor, now });
    expect(decide("methridge", "deactivate", "methridge")).toThrow(RuleError);
    expect(decide("wreckhockey", "deactivate")).toThrow(/holds a belt/);
    expect(decide("persistentlyoverpar", "deactivate")).toThrow(/Commissioner/);
    expect(decide("methridge", "approve")).toThrow(/doesn't apply/);
    decide("methridge", "deactivate")();
    expect(challenge("spicychimis", "methridge")).toThrow(/not an approved player/);
    expect(getStandings(db, { asOf: now }).players.map((r) => r.username)).toContain("methridge");
    decide("methridge", "reactivate")();
    expect(challenge("spicychimis", "methridge")).not.toThrow();
  });
});
