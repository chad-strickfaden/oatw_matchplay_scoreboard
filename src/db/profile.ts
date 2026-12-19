import { eq } from "drizzle-orm";
import type { Db } from "./client";
import { RuleError } from "./matches";
import { players } from "./schema";

export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
export const isTheme = (v: unknown): v is Theme => THEMES.includes(v as Theme);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A player's own settings. `theme: null` follows his device; `email: ""` clears the address. */
export function setOwnProfile(db: Db, args: { username: string; theme?: Theme | null; email?: string }) {
  const set: { theme?: Theme | null; email?: string | null } = {};
  if (args.theme !== undefined) {
    if (args.theme !== null && !isTheme(args.theme)) throw new RuleError("Unknown mode");
    set.theme = args.theme;
  }
  if (args.email !== undefined) {
    const email = args.email.trim();
    if (email && (email.length > 254 || !EMAIL.test(email))) throw new RuleError("That doesn't look like an email address");
    set.email = email || null;
  }
  if (!Object.keys(set).length) return;
  const done = db.update(players).set(set).where(eq(players.username, args.username)).run();
  if (!done.changes) throw new RuleError("Unknown player");
}

export function getOwnProfile(db: Db, username: string) {
  const p = db.select().from(players).where(eq(players.username, username)).get();
  return p ? { theme: isTheme(p.theme) ? p.theme : null, email: p.email ?? "" } : null;
}
