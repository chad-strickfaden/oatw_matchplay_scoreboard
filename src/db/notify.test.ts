import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { beforeEach, describe, expect, it } from "vitest";
import { COMMISSIONER } from "@/config/people";
import { loadMailConfig } from "@/mail/tick";
import { openDb, type Db } from "./client";
import { createChallenge, disputeMatch, reportMatch, respondToChallenge, ruleOnDispute } from "./matches";
import { CONFIRM_KEY, flushOutbox, queueDefenseReminders, type Mailer } from "./notify";
import { confirmOwnEmail, setOwnProfile } from "./profile";
import { outbox, players } from "./schema";
import { seedIfEmpty } from "./seedLib";
import { decideSignup, signUp } from "./signups";

const now = "2027-01-05T12:00:00Z";
const A = "methridge", B = "cussingmussel";
let db: Db;
beforeEach(() => {
  db = openDb(":memory:");
  migrate(db, { migrationsFolder: "./drizzle" });
  seedIfEmpty(db);
});
/** Notifications only; the confirmation emails are covered in profile.test.ts. */
const mail = () => db.select().from(outbox).all().filter((m) => !m.dedupeKey?.startsWith(CONFIRM_KEY));
const email = (u: string, address = `${u}@example.com`) => {
  setOwnProfile(db, { username: u, email: address, now: new Date(now) });
  const token = db.select().from(players).all().find((p) => p.username === u)!.emailToken!;
  db.delete(outbox).run();
  confirmOwnEmail(db, { username: u, token });
};
const challenge = () => createChallenge(db, { postedAt: now, format: "singles", side0: [A], side1: [B], createdBy: A, now });

describe("email notifications", () => {
  it("queues nothing for players with no address", () => {
    const id = challenge();
    respondToChallenge(db, { challengeId: id, by: B, response: "accepted", now });
    reportMatch(db, { challengeId: id, format: "singles", playedAt: now, result: "side0", side0: [A], side1: [B], reportedBy: A, now });
    expect(mail()).toEqual([]);
  });

  it("tells the challenged player, then the challenger when it is answered", () => {
    email(A); email(B);
    const id = challenge();
    expect(mail().map((m) => [m.toEmail, m.subject])).toEqual([[`${B}@example.com`, `@${A} challenged you`]]);
    respondToChallenge(db, { challengeId: id, by: B, response: "accepted", now });
    expect(mail()[1]).toMatchObject({ toUsername: A, subject: `@${B} accepted your challenge` });
  });

  it("tells the other side about a result, with the dispute deadline, but not the reporter", () => {
    email(A); email(B);
    reportMatch(db, { format: "singles", playedAt: now, result: "side0", margin: "2&1", side0: [A], side1: [B], reportedBy: A, now });
    const got = mail();
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ toUsername: B, subject: `@${A} reported a result for your match` });
    expect(got[0]!.body).toContain(`@${A} beat @${B} 2&1`);
    expect(got[0]!.body).toContain("until Jan 12, 2027 to dispute it");
  });

  it("tells the other side about a forfeit too", () => {
    email(B);
    reportMatch(db, { format: "singles", playedAt: now, result: "side0", forfeit: "forfeit", side0: [A], side1: [B], reportedBy: A, now });
    expect(mail()[0]!.body).toContain(`@${A} beat @${B} by forfeit`);
  });

  it("tells the Commissioner about a dispute and a sign-up, and the players about the ruling", () => {
    email(A); email(B); email(COMMISSIONER);
    const matchId = reportMatch(db, { format: "singles", playedAt: now, result: "side0", side0: [A], side1: [B], reportedBy: A, now });
    disputeMatch(db, { matchId, by: B, reason: "I won", now });
    signUp(db, { username: "rookie", displayName: "Rookie", now });
    expect(mail().filter((m) => m.toUsername === COMMISSIONER).map((m) => m.subject)).toEqual([`@${B} disputed a result`, "@rookie signed up"]);
    ruleOnDispute(db, { matchId, actor: COMMISSIONER, ruling: "void", reason: "Card says otherwise", now });
    expect(mail().filter((m) => m.subject.startsWith("Dispute ruling")).map((m) => m.toUsername).sort()).toEqual([B, A].sort());
  });

  it("tells a new player when his sign-up is approved", () => {
    signUp(db, { username: "rookie", displayName: "Rookie", now });
    email("rookie");
    decideSignup(db, { username: "rookie", decision: "approve", actor: COMMISSIONER, now });
    expect(mail().map((m) => m.subject)).toEqual(["You're in: your sign-up was approved"]);
  });

  it("reminds a belt holder at 7 days and at 48 hours, once each", () => {
    email(A);
    const DAY = 24 * 60 * 60 * 1000;
    const card = (ms: number) => [{ name: "World", holders: [{ username: A }], defenseDueAt: "2027-02-01T05:00:00Z", msUntilDue: ms }];
    expect(queueDefenseReminders(db, card(10 * DAY), now)).toBe(0);
    expect(queueDefenseReminders(db, card(6 * DAY), now)).toBe(1);
    expect(queueDefenseReminders(db, card(5 * DAY), now)).toBe(0);
    expect(queueDefenseReminders(db, card(1 * DAY), now)).toBe(1);
    expect(queueDefenseReminders(db, card(0.5 * DAY), now)).toBe(0);
    expect(queueDefenseReminders(db, card(-DAY), now)).toBe(0);
    expect(mail().map((m) => m.subject)).toEqual([
      "Your World title defense is due in 7 days", "Your World title defense is due within 48 hours",
    ]);
  });
});

describe("sending", () => {
  const sentTo: { to: string; subject: string; text: string }[] = [];
  const ok: Mailer = { send: async (m) => { sentTo.push(m); } };
  const down: Mailer = { send: async () => { throw new Error("SMTP is down"); } };
  beforeEach(() => { sentTo.length = 0; });

  it("sends once, with full links and how to stop", async () => {
    email(B);
    challenge();
    const at = new Date(now);
    expect(await flushOutbox(db, ok, { baseUrl: "https://oatw.example/", now: at })).toEqual({ sent: 1, failed: 0 });
    expect(await flushOutbox(db, ok, { baseUrl: "https://oatw.example/", now: at })).toEqual({ sent: 0, failed: 0 });
    expect(sentTo).toHaveLength(1);
    expect(sentTo[0]!.to).toBe(`${B}@example.com`);
    expect(sentTo[0]!.text).toContain("\nhttps://oatw.example/challenges\n");
    expect(sentTo[0]!.text).toContain("clear it at https://oatw.example/profile");
  });

  it("uses the player's confirmed address at sending time, and drops mail once he clears it", async () => {
    email(B);
    challenge();
    setOwnProfile(db, { username: B, email: "new@example.com", now: new Date(now) });
    await flushOutbox(db, ok, { baseUrl: "https://x", now: new Date(now) });
    // Only the confirmation link goes to an unconfirmed address; the challenge waits for it.
    expect(sentTo.map((m) => m.subject)).toEqual(["Confirm your email address for OATW match play"]);
    sentTo.length = 0;
    confirmOwnEmail(db, { username: B, token: db.select().from(players).all().find((p) => p.username === B)!.emailToken! });
    await flushOutbox(db, ok, { baseUrl: "https://x", now: new Date(now) });
    expect(sentTo.map((m) => m.to)).toEqual(["new@example.com"]);
    createChallenge(db, { postedAt: now, format: "singles", side0: ["wreckhockey"], side1: [B], createdBy: "wreckhockey", now });
    setOwnProfile(db, { username: B, email: "" });
    expect(await flushOutbox(db, ok, { baseUrl: "https://x", now: new Date(now) })).toEqual({ sent: 0, failed: 0 });
    expect(sentTo).toHaveLength(1);
  });

  it("retries a failure, gives up after 5 tries, and drops mail older than a day", async () => {
    email(B);
    challenge();
    const at = new Date(now);
    for (let i = 0; i < 5; i++) expect(await flushOutbox(db, down, { baseUrl: "https://x", now: at })).toEqual({ sent: 0, failed: 1 });
    expect(await flushOutbox(db, ok, { baseUrl: "https://x", now: at })).toEqual({ sent: 0, failed: 0 });
    expect(mail()[0]).toMatchObject({ sentAt: null, attempts: 5, lastError: "SMTP is down" });

    createChallenge(db, { postedAt: now, format: "singles", side0: ["wreckhockey"], side1: [B], createdBy: "wreckhockey", now });
    const later = new Date(at.getTime() + 25 * 60 * 60 * 1000);
    expect(await flushOutbox(db, ok, { baseUrl: "https://x", now: later })).toEqual({ sent: 0, failed: 0 });
    expect(sentTo).toHaveLength(0);
  });
});

describe("mail config", () => {
  it("is off unless the user, password and base URL are all set", () => {
    expect(loadMailConfig({})).toBeNull();
    expect(loadMailConfig({ OATW_SMTP_USER: "a@gmail.com", OATW_SMTP_PASSWORD: "x" })).toBeNull();
    expect(loadMailConfig({ OATW_SMTP_USER: "a@gmail.com", OATW_SMTP_PASSWORD: "abcd efgh ijkl mnop", OATW_BASE_URL: "https://x" }))
      .toMatchObject({ host: "smtp.gmail.com", port: 465, password: "abcdefghijklmnop", from: "OATW Match Play <a@gmail.com>" });
  });
});
