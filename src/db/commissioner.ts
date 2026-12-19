import { postUrl } from "./matches";
import { desc } from "drizzle-orm";
import type { Db } from "./client";
import { auditLog, belts, challenges, matchPlayers, matches, players } from "./schema";

export interface AdminMatch {
  id: number;
  format: string;
  beltName: string | null;
  playedAt: string;
  result: string;
  margin: string | null;
  course: string | null;
  forfeit: string | null;
  scorecard: string | null;
  reportedBy: string;
  reportedAt: string;
  /** confirmed | waiting | voided */
  state: "confirmed" | "waiting" | "voided";
  forceConfirmedBy: string | null;
  voidReason: string | null;
  discourseUrl: string | null;
  side0: { username: string; displayName: string; confirmed: boolean }[];
  side1: { username: string; displayName: string; confirmed: boolean }[];
}

/** Newest reported first. Voided matches stay listed so nothing disappears silently. */
export function listAdminMatches(db: Db, limit = 40): AdminMatch[] {
  const rows = db.select().from(matches).orderBy(desc(matches.reportedAt), desc(matches.id)).limit(limit).all();
  const nameOf = new Map(db.select().from(players).all().map((p) => [p.username, p.displayName]));
  const beltName = new Map(db.select().from(belts).all().map((b) => [b.id, b.name]));
  const mp = db.select().from(matchPlayers).all();
  const url = new Map(db.select().from(challenges).all().map((c) => [c.id, postUrl(c.discourseUrl)]));
  return rows.map((m) => {
    const side = (n: number) =>
      mp.filter((r) => r.matchId === m.id && r.side === n)
        .map((r) => ({ username: r.username, displayName: nameOf.get(r.username) ?? r.username, confirmed: r.confirmedAt !== null }));
    return {
      id: m.id, format: m.format, beltName: m.beltId ? (beltName.get(m.beltId) ?? m.beltId) : null,
      playedAt: m.playedAt, result: m.result, margin: m.margin, course: m.course, forfeit: m.forfeit,
      scorecard: m.scorecardPath, reportedBy: m.reportedBy, reportedAt: m.reportedAt,
      state: m.voidedAt ? "voided" : m.confirmedAt ? "confirmed" : "waiting",
      forceConfirmedBy: m.forceConfirmedBy, voidReason: m.voidReason,
      discourseUrl: m.challengeId !== null ? (url.get(m.challengeId) ?? null) : null,
      side0: side(0), side1: side(1),
    };
  });
}

export interface AuditEntry {
  id: number;
  at: string;
  actor: string;
  action: string;
  targetType: string;
  targetId: string;
  detail: Record<string, unknown> | null;
}

export function listAudit(db: Db, limit = 50): AuditEntry[] {
  return db.select().from(auditLog).orderBy(desc(auditLog.id)).limit(limit).all().map((a) => {
    let detail: Record<string, unknown> | null = null;
    try { detail = a.detail ? (JSON.parse(a.detail) as Record<string, unknown>) : null; } catch { /* keep null */ }
    return { id: a.id, at: a.at, actor: a.actor, action: a.action, targetType: a.targetType, targetId: a.targetId, detail };
  });
}

export function listPlayers(db: Db) {
  return db.select().from(players).all().sort((a, b) => a.displayName.localeCompare(b.displayName));
}

/** Approved players: the ones who can be picked as an opponent or partner. */
export const listActivePlayers = (db: Db) => listPlayers(db).filter((p) => p.status === "approved");
