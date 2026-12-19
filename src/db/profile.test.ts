import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { beforeEach, describe, expect, it } from "vitest";
import { openDb, type Db } from "./client";
import { RuleError } from "./matches";
import { flushOutbox } from "./notify";
import { confirmOwnEmail, getOwnProfile, resendConfirmation, setOwnProfile } from "./profile";
import { outbox, players } from "./schema";
import { seedIfEmpty } from "./seedLib";

let db: Db;
beforeEach(() => {
  db = openDb(":memory:");
  migrate(db, { migrationsFolder: "./drizzle" });
  seedIfEmpty(db);
});

describe("a player's own profile", () => {
  it("starts with no mode and no email", () => {
    expect(getOwnProfile(db, "methridge")).toEqual({ theme: null, email: "", emailConfirmed: false });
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
    expect(getOwnProfile(db, "methridge")).toEqual({ theme: "light", email: "m@example.com", emailConfirmed: false });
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

describe("confirming an email address", () => {
  const now = new Date("2027-01-05T12:00:00Z");
  const U = "methridge";
  const token = () => db.select().from(players).all().find((p) => p.username === U)!.emailToken!;
  const sent: { to: string; text: string }[] = [];
  const flush = () => flushOutbox(db, { send: async (m) => { sent.push(m); } }, { baseUrl: "https://oatw.example", now });
  beforeEach(() => { sent.length = 0; });

  it("emails a link to the new address, and the link confirms it for that player only", async () => {
    setOwnProfile(db, { username: U, email: "m@example.com", now });
    await flush();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe("m@example.com");
    expect(sent[0]!.text).toContain(`https://oatw.example/profile/confirm?token=${token()}`);
    const t = token();
    expect(() => confirmOwnEmail(db, { username: "cussingmussel", token: t })).toThrow(RuleError);
    expect(() => confirmOwnEmail(db, { username: U, token: "" })).toThrow(RuleError);
    expect(() => confirmOwnEmail(db, { username: U, token: "wrong" })).toThrow(RuleError);
    confirmOwnEmail(db, { username: U, token: t, now });
    expect(getOwnProfile(db, U)?.emailConfirmed).toBe(true);
    confirmOwnEmail(db, { username: U, token: t, now }); // opening the link twice is fine
  });

  it("keeps the confirmation when the same address is saved again, and loses it when the address changes", () => {
    setOwnProfile(db, { username: U, email: "m@example.com", now });
    const first = token();
    confirmOwnEmail(db, { username: U, token: first, now });
    setOwnProfile(db, { username: U, email: "m@example.com", theme: "dark", now });
    expect(getOwnProfile(db, U)?.emailConfirmed).toBe(true);
    setOwnProfile(db, { username: U, email: "other@example.com", now });
    expect(getOwnProfile(db, U)?.emailConfirmed).toBe(false);
    expect(() => confirmOwnEmail(db, { username: U, token: first })).toThrow(RuleError);
  });

  it("does not send a link for an address that was changed or cleared before it went out", async () => {
    setOwnProfile(db, { username: U, email: "victim@example.com", now });
    setOwnProfile(db, { username: U, email: "m@example.com", now });
    await flush();
    expect(sent.map((m) => m.to)).toEqual(["m@example.com"]);
    setOwnProfile(db, { username: U, email: "", now });
    expect(db.select().from(players).all().find((p) => p.username === U)).toMatchObject({ email: null, emailToken: null });
  });

  it("resends on request, only the newest link works, and at most 3 go out a day", async () => {
    setOwnProfile(db, { username: U, email: "m@example.com", now });
    const first = token();
    resendConfirmation(db, { username: U, now });
    expect(() => confirmOwnEmail(db, { username: U, token: first })).toThrow(RuleError);
    await flush();
    expect(sent).toHaveLength(1);
    resendConfirmation(db, { username: U, now });
    expect(() => resendConfirmation(db, { username: U, now })).toThrow(/3 confirmation emails/);
    expect(() => setOwnProfile(db, { username: U, email: "x@example.com", now })).toThrow(RuleError);
    expect(getOwnProfile(db, U)?.email).toBe("m@example.com");
    setOwnProfile(db, { username: U, email: "", now }); // clearing always works
    setOwnProfile(db, { username: U, email: "x@example.com", now: new Date(now.getTime() + 25 * 60 * 60 * 1000) });
    expect(db.select().from(outbox).all()).toHaveLength(4);
    confirmOwnEmail(db, { username: U, token: token() });
    expect(() => resendConfirmation(db, { username: U })).toThrow(RuleError);
  });
});
