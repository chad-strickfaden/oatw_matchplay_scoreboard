import { and, eq, isNull, lt } from "drizzle-orm";
import { COMMISSIONER } from "@/config/people";
import { rules } from "@/config/rules";
import type { Db, DbLike } from "./client";
import { outbox, players } from "./schema";

const DAY_MS = 24 * 60 * 60 * 1000;
const iso = (d: Date | string) => (typeof d === "string" ? d : d.toISOString());
const sameUser = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Marks the email that asks a player to confirm his address; the only kind sent to an unconfirmed one. */
export const CONFIRM_KEY = "confirm:";

export const names = (side: string[]) => side.map((u) => `@${u}`).join(" and ");

const fmtDay = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium" });
const fmtWhen = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" });
export const etDayOf = (at: string) => fmtDay.format(new Date(at));
export const etWhen = (at: string) => `${fmtWhen.format(new Date(at))} ET`;

/**
 * Queues one email per recipient who has a confirmed address in his profile. `key` makes it once-only.
 * Call it inside the transaction that records the event.
 */
export function queueEmail(
  db: DbLike,
  args: { to: string[]; subject: string; lines: string[]; now: Date | string; key?: string },
): number {
  const all = db.select().from(players).all();
  let queued = 0;
  for (const u of new Set(args.to)) {
    const p = all.find((x) => sameUser(x.username, u));
    if (!p?.email || !p.emailConfirmedAt) continue;
    const done = db.insert(outbox)
      .values({
        dedupeKey: args.key ? `${args.key}:${p.username}` : null,
        toUsername: p.username, toEmail: p.email, subject: args.subject, body: args.lines.join("\n"), createdAt: iso(args.now),
      })
      .onConflictDoNothing()
      .run();
    queued += done.changes;
  }
  return queued;
}

export const toCommissioner = (db: DbLike, a: { subject: string; lines: string[]; now: Date | string }) =>
  queueEmail(db, { ...a, to: [COMMISSIONER] });

/** Reminders to a belt holder that a defense is due in 7 days, and again at 48 hours. Safe to call often. */
export function queueDefenseReminders(
  db: Db,
  cards: { name: string; holders: { username: string }[]; defenseDueAt: string | null; msUntilDue: number | null }[],
  now: Date | string,
): number {
  let queued = 0;
  for (const c of cards) {
    if (!c.defenseDueAt || c.msUntilDue === null || c.msUntilDue <= 0 || !c.holders.length) continue;
    const step = c.msUntilDue <= 2 * DAY_MS ? "48h" : c.msUntilDue <= 7 * DAY_MS ? "7d" : null;
    if (!step) continue;
    queued += queueEmail(db, {
      to: c.holders.map((h) => h.username),
      key: `defense:${c.name}:${c.defenseDueAt}:${step}`,
      subject: `Your ${c.name} title defense is due ${step === "48h" ? "within 48 hours" : "in 7 days"}`,
      lines: [
        `Your next ${c.name} title defense is due by ${etWhen(c.defenseDueAt)}.`,
        rules.missedDefense === "strip"
          ? "Miss it and you are stripped: the belt goes to the No. 1 contender."
          : "Miss it and it counts as a loss.",
        "", "The belt board:", "/",
      ],
      now,
    });
  }
  return queued;
}

export interface Mailer {
  send(m: { to: string; subject: string; text: string }): Promise<void>;
}

const MAX_ATTEMPTS = 5;

/** Sends what is waiting. Mail older than a day is dropped, so nothing stale goes out after an outage. */
export async function flushOutbox(db: Db, mailer: Mailer, opts: { baseUrl: string; now?: Date }): Promise<{ sent: number; failed: number }> {
  const now = opts.now ?? new Date();
  const base = opts.baseUrl.replace(/\/$/, "");
  db.update(outbox)
    .set({ lastError: "Not sent within a day, so dropped", attempts: MAX_ATTEMPTS })
    .where(and(isNull(outbox.sentAt), lt(outbox.attempts, MAX_ATTEMPTS), lt(outbox.createdAt, new Date(now.getTime() - DAY_MS).toISOString())))
    .run();
  const waiting = db.select().from(outbox).where(and(isNull(outbox.sentAt), lt(outbox.attempts, MAX_ATTEMPTS))).all();
  let sent = 0, failed = 0;
  const current = new Map(db.select().from(players).all().map((p) => [p.username, p]));
  const drop = (id: number, why: string) => db.update(outbox).set({ attempts: MAX_ATTEMPTS, lastError: why }).where(eq(outbox.id, id)).run();
  for (const m of waiting) {
    // The player may have cleared or changed his address since this was queued.
    const p = current.get(m.toUsername);
    const confirming = m.dedupeKey?.startsWith(CONFIRM_KEY) ?? false;
    if (!p?.email) { drop(m.id, "Address removed, so dropped"); continue; }
    if (confirming && (p.email !== m.toEmail || CONFIRM_KEY + p.emailToken !== m.dedupeKey)) { drop(m.id, "No longer the address to confirm, so dropped"); continue; }
    // A changed address gets nothing until it is confirmed; this waits for that, up to a day.
    if (!confirming && !p.emailConfirmedAt) continue;
    const to = p.email;
    const body = m.body.split("\n").map((l) => (l.startsWith("/") ? base + l : l));
    const text = (confirming ? body : [
      ...body,
      "", "--",
      `Ohio Against The World match play. You get these because @${m.toUsername} has this address in his profile.`,
      `To stop them, clear it at ${base}/profile`,
    ]).join("\n");
    try {
      await mailer.send({ to, subject: m.subject, text });
      db.update(outbox).set({ sentAt: new Date().toISOString(), toEmail: to, attempts: m.attempts + 1, lastError: null }).where(eq(outbox.id, m.id)).run();
      sent++;
    } catch (e) {
      db.update(outbox).set({ attempts: m.attempts + 1, lastError: String(e instanceof Error ? e.message : e).slice(0, 300) }).where(eq(outbox.id, m.id)).run();
      failed++;
    }
  }
  return { sent, failed };
}
