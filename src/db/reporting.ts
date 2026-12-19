import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "./client";
import { disputeDeadline, postUrl } from "./matches";
import { belts, challengePlayers, challenges, matchPlayers, matches, players } from "./schema";

export interface Side {
  username: string;
  displayName: string;
}

export interface ReportableChallenge {
  id: number;
  /** Null when the challenge was made on the site with no Discourse post. */
  discourseUrl: string | null;
  postedAt: string;
  format: string;
  beltId: string | null;
  beltName: string | null;
  /** The challengers' pick for a tag match: best_ball or alt_shot. */
  tagFormat: string | null;
  side0: Side[];
  side1: Side[];
  status: string;
  createdBy: string;
  respondedAt: string | null;
  forced: boolean;
  deadlineAt: string | null;
}

export interface PendingMatch {
  matchId: number;
  format: string;
  beltName: string | null;
  playedAt: string;
  result: string;
  margin: string | null;
  forfeit: string | null;
  reportedBy: string;
  reportedByName: string;
  side0: (Side & { confirmed: boolean })[];
  side1: (Side & { confirmed: boolean })[];
}

const names = (db: Db) =>
  new Map(db.select().from(players).all().map((p) => [p.username, p.displayName]));

function challengeSides(db: Db, ids: number[]) {
  const nameOf = names(db);
  const rows = ids.length
    ? db.select().from(challengePlayers).where(inArray(challengePlayers.challengeId, ids)).all()
    : [];
  return (id: number, side: number): Side[] =>
    rows
      .filter((r) => r.challengeId === id && r.side === side)
      .map((r) => ({ username: r.username, displayName: nameOf.get(r.username) ?? r.username }));
}

function toReportable(db: Db, rows: (typeof challenges.$inferSelect)[]): ReportableChallenge[] {
  const sides = challengeSides(db, rows.map((r) => r.id));
  const beltName = new Map(db.select().from(belts).all().map((b) => [b.id, b.name]));
  return rows.map((c) => ({
    id: c.id,
    discourseUrl: postUrl(c.discourseUrl),
    postedAt: c.postedAt,
    format: c.format,
    beltId: c.beltId,
    beltName: c.beltId ? (beltName.get(c.beltId) ?? c.beltId) : null,
    tagFormat: c.tagFormat,
    side0: sides(c.id, 0),
    side1: sides(c.id, 1),
    status: c.status,
    createdBy: c.createdBy,
    respondedAt: c.respondedAt,
    forced: c.forced,
    deadlineAt: c.deadlineAt,
  }));
}

/** Every challenge, newest first. They are all public league business. */
export function listChallenges(db: Db): ReportableChallenge[] {
  return toReportable(db, db.select().from(challenges).orderBy(desc(challenges.postedAt), desc(challenges.id)).all());
}

/** One accepted, not-yet-played challenge. Null if it is missing or in any other state. */
export function getChallengeToReport(db: Db, id: number): ReportableChallenge | null {
  const row = db
    .select()
    .from(challenges)
    .where(and(eq(challenges.id, id), eq(challenges.status, "accepted")))
    .get();
  return row ? (toReportable(db, [row])[0] ?? null) : null;
}

/** Accepted challenges waiting for a result. The Commissioner sees all of them. */
export function getReportableChallenges(db: Db, viewer: string, isCommissioner: boolean): ReportableChallenge[] {
  const all = toReportable(
    db,
    db.select().from(challenges).where(eq(challenges.status, "accepted")).orderBy(asc(challenges.postedAt)).all(),
  );
  if (isCommissioner) return all;
  return all.filter((c) => [...c.side0, ...c.side1].some((p) => p.username === viewer));
}

/** Reported matches the viewer is in that are not confirmed or voided yet. */
export function getUnsettledMatches(db: Db, viewer: string): { needMe: PendingMatch[]; waitingOnOthers: PendingMatch[] } {
  const mine = db.select().from(matchPlayers).where(eq(matchPlayers.username, viewer)).all();
  const ids = mine.map((r) => r.matchId);
  if (ids.length === 0) return { needMe: [], waitingOnOthers: [] };

  const open = db
    .select()
    .from(matches)
    .where(and(inArray(matches.id, ids), isNull(matches.confirmedAt), isNull(matches.voidedAt)))
    .orderBy(desc(matches.reportedAt))
    .all();
  const nameOf = names(db);
  const beltName = new Map(db.select().from(belts).all().map((b) => [b.id, b.name]));
  const rows = open.length
    ? db.select().from(matchPlayers).where(inArray(matchPlayers.matchId, open.map((m) => m.id))).all()
    : [];

  const out = open.map((m): PendingMatch => {
    const side = (n: number) =>
      rows
        .filter((r) => r.matchId === m.id && r.side === n)
        .map((r) => ({ username: r.username, displayName: nameOf.get(r.username) ?? r.username, confirmed: r.confirmedAt !== null }));
    return {
      matchId: m.id,
      format: m.format,
      beltName: m.beltId ? (beltName.get(m.beltId) ?? m.beltId) : null,
      playedAt: m.playedAt,
      result: m.result,
      margin: m.margin,
      forfeit: m.forfeit,
      reportedBy: m.reportedBy,
      reportedByName: nameOf.get(m.reportedBy) ?? m.reportedBy,
      side0: side(0),
      side1: side(1),
    };
  });
  const iConfirmed = (p: PendingMatch) =>
    [...p.side0, ...p.side1].find((s) => s.username === viewer)?.confirmed ?? true;
  return { needMe: out.filter((p) => !iConfirmed(p)), waitingOnOthers: out.filter(iConfirmed) };
}

export interface PostedResult {
  matchId: number;
  format: string;
  tagFormat: string | null;
  beltName: string | null;
  playedAt: string;
  reportedAt: string;
  result: string;
  margin: string | null;
  course: string | null;
  forfeit: string | null;
  reportedBy: string;
  reportedByName: string;
  side0: Side[];
  side1: Side[];
  /** posted | disputed (waiting on the Commissioner) | stands (dispute ruled, result kept) */
  state: "posted" | "disputed" | "stands";
  disputedByName: string | null;
  disputeReason: string | null;
  /** When the window to dispute closes. */
  disputeBy: string;
}

/**
 * Results that count, newest first: confirmed and not voided. With `player`, only that player's
 * matches. With `disputedOnly`, only the ones waiting on a ruling.
 */
export function listPostedResults(
  db: Db,
  opts: { player?: string; disputedOnly?: boolean; limit?: number } = {},
): PostedResult[] {
  const nameOf = names(db);
  const beltName = new Map(db.select().from(belts).all().map((b) => [b.id, b.name]));
  const mp = db.select().from(matchPlayers).all();
  const mineIds = opts.player ? new Set(mp.filter((r) => r.username === opts.player).map((r) => r.matchId)) : null;
  const rows = db.select().from(matches).where(isNull(matches.voidedAt)).orderBy(desc(matches.playedAt), desc(matches.id)).all()
    .filter((m) => m.confirmedAt !== null)
    .filter((m) => !mineIds || mineIds.has(m.id))
    .filter((m) => !opts.disputedOnly || (m.disputedAt !== null && m.disputeRuling === null))
    .slice(0, opts.limit ?? 20);
  return rows.map((m) => {
    const side = (n: number): Side[] =>
      mp.filter((r) => r.matchId === m.id && r.side === n)
        .map((r) => ({ username: r.username, displayName: nameOf.get(r.username) ?? r.username }));
    return {
      matchId: m.id, format: m.format, tagFormat: m.tagFormat,
      beltName: m.beltId ? (beltName.get(m.beltId) ?? m.beltId) : null,
      playedAt: m.playedAt, reportedAt: m.reportedAt, result: m.result, margin: m.margin, course: m.course,
      forfeit: m.forfeit, reportedBy: m.reportedBy, reportedByName: nameOf.get(m.reportedBy) ?? m.reportedBy,
      side0: side(0), side1: side(1),
      state: m.disputedAt === null ? "posted" : m.disputeRuling === null ? "disputed" : "stands",
      disputedByName: m.disputedBy ? (nameOf.get(m.disputedBy) ?? m.disputedBy) : null,
      disputeReason: m.disputeReason,
      disputeBy: disputeDeadline(m.reportedAt),
    };
  });
}

/** Open challenges this player still has to accept or decline. */
export function countChallengesWaitingOn(db: Db, username: string): number {
  return db
    .select({ id: challenges.id })
    .from(challenges)
    .innerJoin(challengePlayers, eq(challengePlayers.challengeId, challenges.id))
    .where(and(eq(challenges.status, "open"), eq(challengePlayers.username, username), eq(challengePlayers.side, 1)))
    .all().length;
}
