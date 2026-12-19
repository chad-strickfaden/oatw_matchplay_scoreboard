import { eq } from "drizzle-orm";
import { COMMISSIONER } from "@/config/people";
import type { Db } from "./client";
import { getStandings } from "./engineData";
import { RuleError } from "./matches";
import { queueEmail, toCommissioner } from "./notify";
import { auditLog, players } from "./schema";

export const PLAYER_STATUSES = ["pending", "approved", "declined", "inactive"] as const;
export type PlayerStatus = (typeof PLAYER_STATUSES)[number];

const sameUser = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const iso = (d: Date | string) => (typeof d === "string" ? d : d.toISOString());

/**
 * A group member's first login. He becomes a pending player until the Commissioner approves him.
 * Does nothing for a known player. The Commissioner is approved from the start.
 */
export function signUp(db: Db, args: { username: string; displayName: string; now: Date | string }): PlayerStatus {
  const known = db.select().from(players).all().find((p) => sameUser(p.username, args.username));
  if (known) return known.status as PlayerStatus;
  const status: PlayerStatus = sameUser(args.username, COMMISSIONER) ? "approved" : "pending";
  db.insert(players)
    .values({ username: args.username, displayName: args.displayName || args.username, status, signedUpAt: iso(args.now) })
    .run();
  if (status === "pending") {
    toCommissioner(db, {
      now: args.now, subject: `@${args.username} signed up`,
      lines: [`@${args.username} signed up and is waiting for your approval.`, "", "Approve or decline here:", "/commissioner#signups"],
    });
  }
  return status;
}

export const countPendingSignups = (db: Db): number =>
  db.select({ u: players.username }).from(players).where(eq(players.status, "pending")).all().length;

export type SignupDecision = "approve" | "decline" | "deactivate" | "reactivate";

const NEXT: Record<SignupDecision, { from: PlayerStatus[]; to: PlayerStatus }> = {
  approve: { from: ["pending", "declined"], to: "approved" },
  decline: { from: ["pending"], to: "declined" },
  deactivate: { from: ["approved"], to: "inactive" },
  reactivate: { from: ["inactive"], to: "approved" },
};

/** The Commissioner approves or declines a sign-up, or turns a player off or back on. Audit logged. */
export function decideSignup(
  db: Db,
  args: { username: string; decision: SignupDecision; paidNote?: string; actor: string; now: Date | string },
) {
  if (args.actor !== COMMISSIONER) throw new RuleError("Only the Commissioner can do that");
  const step = NEXT[args.decision];
  if (!step) throw new RuleError("Unknown decision");
  const note = args.paidNote?.trim() ?? "";
  if (note.length > 200) throw new RuleError("Keep the fee note under 200 characters");
  db.transaction((tx) => {
    const p = tx.select().from(players).where(eq(players.username, args.username)).get();
    if (!p) throw new RuleError("Unknown player");
    if (!step.from.includes(p.status as PlayerStatus)) throw new RuleError(`@${p.username} is ${p.status}, so that doesn't apply`);
    if (args.decision === "deactivate") {
      if (sameUser(p.username, COMMISSIONER)) throw new RuleError("The Commissioner can't be deactivated");
      const held = Object.entries(getStandings(tx as unknown as Db, { asOf: iso(args.now) }).holders)
        .filter(([, h]) => h?.includes(p.username))
        .map(([belt]) => belt);
      if (held.length) throw new RuleError(`@${p.username} holds a belt. Vacate it first.`);
    }
    const set: { status: PlayerStatus; paidNote?: string } = { status: step.to };
    if (args.decision === "approve" && note) set.paidNote = note;
    tx.update(players).set(set).where(eq(players.username, p.username)).run();
    if (args.decision === "approve" || args.decision === "decline") {
      queueEmail(tx, {
        to: [p.username], now: args.now, key: `signup:${args.decision}:${iso(args.now)}`,
        subject: args.decision === "approve" ? "You're in: your sign-up was approved" : "Your sign-up was declined",
        lines: args.decision === "approve"
          ? ["The Commissioner approved your sign-up. You can report results and post challenges now.", "", "Report a result:", "/report"]
          : ["The Commissioner declined your sign-up. Talk to him if that's a mistake."],
      });
    }
    tx.insert(auditLog)
      .values({
        at: iso(args.now),
        actor: args.actor,
        action: `player_${args.decision}`,
        targetType: "player",
        targetId: p.username,
        detail: JSON.stringify({ before: p.status, after: step.to, ...(set.paidNote ? { paidNote: set.paidNote } : {}) }),
      })
      .run();
  });
}
