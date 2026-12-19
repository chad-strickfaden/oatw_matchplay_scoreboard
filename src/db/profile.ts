import { randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, gt, like } from "drizzle-orm";
import type { Db, DbLike } from "./client";
import { RuleError } from "./matches";
import { CONFIRM_KEY } from "./notify";
import { outbox, players } from "./schema";

export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
export const isTheme = (v: unknown): v is Theme => THEMES.includes(v as Theme);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Confirmation emails per player per day, so the site can't be used to pester someone else's inbox. */
export const MAX_CONFIRM_EMAILS_PER_DAY = 3;

/** Queues the email with the link that confirms `email`. Sent to that address even though it is unconfirmed. */
function queueConfirmation(db: DbLike, username: string, email: string, now: Date): string {
  const since = new Date(now.getTime() - DAY_MS).toISOString();
  const recent = db.select().from(outbox)
    .where(and(eq(outbox.toUsername, username), like(outbox.dedupeKey, `${CONFIRM_KEY}%`), gt(outbox.createdAt, since)))
    .all().length;
  if (recent >= MAX_CONFIRM_EMAILS_PER_DAY) {
    throw new RuleError(`Only ${MAX_CONFIRM_EMAILS_PER_DAY} confirmation emails go out a day. Try again tomorrow.`);
  }
  const token = randomBytes(24).toString("base64url");
  db.insert(outbox).values({
    dedupeKey: CONFIRM_KEY + token,
    toUsername: username, toEmail: email,
    subject: "Confirm your email address for OATW match play",
    body: [
      `@${username} entered this address for OATW match play notifications.`,
      "If that was you, sign in and open this link to confirm it:",
      `/profile/confirm?token=${token}`,
      "", "If it wasn't you, ignore this email. Nothing more is sent to an address that isn't confirmed.",
    ].join("\n"),
    createdAt: now.toISOString(),
  }).run();
  return token;
}

/**
 * A player's own settings. `theme: null` follows his device; `email: ""` clears the address.
 * A new address gets a confirmation email, and no notifications until he opens its link.
 */
export function setOwnProfile(db: Db, args: { username: string; theme?: Theme | null; email?: string; now?: Date }) {
  const set: Partial<typeof players.$inferInsert> = {};
  if (args.theme !== undefined) {
    if (args.theme !== null && !isTheme(args.theme)) throw new RuleError("Unknown mode");
    set.theme = args.theme;
  }
  let email: string | null | undefined;
  if (args.email !== undefined) {
    email = args.email.trim() || null;
    if (email && (email.length > 254 || !EMAIL.test(email))) throw new RuleError("That doesn't look like an email address");
  }
  db.transaction((tx) => {
    const p = tx.select().from(players).where(eq(players.username, args.username)).get();
    if (!p) throw new RuleError("Unknown player");
    if (email !== undefined && email !== (p.email ?? null)) {
      set.email = email;
      set.emailConfirmedAt = null;
      set.emailToken = email ? queueConfirmation(tx, p.username, email, args.now ?? new Date()) : null;
    }
    if (Object.keys(set).length) tx.update(players).set(set).where(eq(players.username, p.username)).run();
  });
}

/** Sends the confirmation link again, to an address that is still unconfirmed. */
export function resendConfirmation(db: Db, args: { username: string; now?: Date }) {
  db.transaction((tx) => {
    const p = tx.select().from(players).where(eq(players.username, args.username)).get();
    if (!p?.email || p.emailConfirmedAt) throw new RuleError("There is no address waiting to be confirmed");
    const emailToken = queueConfirmation(tx, p.username, p.email, args.now ?? new Date());
    tx.update(players).set({ emailToken }).where(eq(players.username, p.username)).run();
  });
}

/** The link in the confirmation email. Only the signed-in player himself can use it, and only the latest link works. */
export function confirmOwnEmail(db: Db, args: { username: string; token: string; now?: Date }) {
  const p = db.select().from(players).where(eq(players.username, args.username)).get();
  if (p?.email && p.emailConfirmedAt) return;
  const a = Buffer.from(p?.emailToken ?? ""), b = Buffer.from(args.token);
  if (!p?.email || !a.length || a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new RuleError("That link is old or belongs to another player. Send a new one from your profile.");
  }
  db.update(players).set({ emailConfirmedAt: (args.now ?? new Date()).toISOString(), emailToken: null })
    .where(eq(players.username, p.username)).run();
}

export function getOwnProfile(db: Db, username: string) {
  const p = db.select().from(players).where(eq(players.username, username)).get();
  return p ? { theme: isTheme(p.theme) ? p.theme : null, email: p.email ?? "", emailConfirmed: !!p.email && !!p.emailConfirmedAt } : null;
}
