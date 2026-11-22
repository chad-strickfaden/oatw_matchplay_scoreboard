import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "./client";
import { belts, challengePlayers, challenges, matchPlayers, matches, players } from "./schema";

export interface Side {
  username: string;
  displayName: string;
}

export interface ReportableChallenge {
  id: number;
  discourseUrl: string;
  postedAt: string;
  format: string;
  beltId: string | null;
  beltName: string | null;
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
    discourseUrl: c.discourseUrl,
    postedAt: c.postedAt,
    format: c.format,
    beltId: c.beltId,
    beltName: c.beltId ? (beltName.get(c.beltId) ?? c.beltId) : null,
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
