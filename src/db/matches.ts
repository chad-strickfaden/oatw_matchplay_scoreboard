import { randomUUID } from "node:crypto";
import { and, eq, gt, inArray } from "drizzle-orm";
import { activeBelts, rules, type BeltId } from "@/config/rules";
import { isRegion } from "@/config/regions";
import { COMMISSIONER } from "@/config/people";
import { canChallengeForBelt, type TitleMatchRecord } from "@/engine/eligibility";
import type { Format } from "@/engine/types";
import type { Db, DbLike } from "./client";
import { getStandings } from "./engineData";
import { etDayOf, names, queueEmail, toCommissioner } from "./notify";
import {
  auditLog,
  challengePlayers,
  challenges,
  matchPlayers,
  matches,
  players,
  vacatePlayers,
  vacates,
} from "./schema";

/** A rule was broken (bad input, wrong state, not allowed). Safe to show to the user. */
export class RuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuleError";
  }
}

export type MatchResult = "side0" | "side1" | "halved";
export type TagFormat = "best_ball" | "alt_shot";
const DAY_MS = 24 * 60 * 60 * 1000;

function checkTagFormat(format: Format, tagFormat: TagFormat | undefined) {
  if (tagFormat === undefined) return;
  if (tagFormat !== "best_ball" && tagFormat !== "alt_shot") throw new RuleError("Tag format is best ball or alternate shot");
  if (format !== "tag") throw new RuleError("Only a tag match has a tag format");
}
export type ChallengeStatus = "open" | "accepted" | "declined" | "expired" | "withdrawn" | "played";

const teamSize: Record<Format, number> = { singles: 1, tag: 2, dual: 2 };

function checkSides(db: Db, format: Format, side0: string[], side1: string[]) {
  const size = teamSize[format];
  if (!size) throw new RuleError(`Unknown format "${format}"`);
  if (side0.length !== size || side1.length !== size) {
    throw new RuleError(`${format} needs ${size} player(s) per side`);
  }
  const all = [...side0, ...side1];
  if (new Set(all).size !== all.length) throw new RuleError("A player can only appear once");
  for (const u of all) {
    const p = db.select().from(players).where(eq(players.username, u)).get();
    if (!p) throw new RuleError(`Unknown player @${u}`);
    if (p.status !== "approved") throw new RuleError(`@${u} is not an approved player`);
  }
}

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && [...a].sort().join("\n") === [...b].sort().join("\n");

const iso = (d: Date | string) => (typeof d === "string" ? d : d.toISOString());

// ---------------------------------------------------------------------------
// Challenges
// ---------------------------------------------------------------------------

/**
 * A challenge made on the site with no Discourse post. The column is required and unique, so
 * these store this prefix plus a random id; postUrl() turns it back into "no post".
 */
const NO_POST = "no-post:";
export const postUrl = (stored: string): string | null => (stored.startsWith(NO_POST) ? null : stored);

export interface NewChallenge {
  /** The Discourse post. Required when rules.requireChallenge is on ("no post, no points"). */
  discourseUrl?: string;
  postedAt: string;
  format: Format;
  beltId?: BeltId;
  /** The challengers' pick for a tag match. */
  tagFormat?: TagFormat;
  /** side0 is the challenging side and must include whoever posted it. */
  side0: string[];
  side1: string[];
  createdBy: string;
  forced?: boolean;
  deadlineAt?: string;
  /** When the challenge is made, for belt ownership. Defaults to the current time. */
  now?: Date | string;
}

/** Confirmed, unvoided title matches for one belt, for the rematch rule. */
function titleRecords(db: DbLike, belt: BeltId): TitleMatchRecord[] {
  const rows = db.select().from(matches).where(and(eq(matches.beltId, belt))).all()
    .filter((m) => m.confirmedAt && !m.voidedAt);
  if (rows.length === 0) return [];
  const players = db.select().from(matchPlayers).where(inArray(matchPlayers.matchId, rows.map((m) => m.id))).all();
  return rows.map((m) => {
    const side = (n: number) => players.filter((p) => p.matchId === m.id && p.side === n).map((p) => p.username);
    return {
      belt, at: m.playedAt, challengers: side(0), defenders: side(1),
      winner: m.result === "side0" ? "challenger" : m.result === "side1" ? "defender" : "halved",
    };
  });
}

/** Belt rules for a new challenge or a title match reported without one. Throws a RuleError that is safe to show. */
function checkBeltChallenge(db: Db, c: Pick<NewChallenge, "beltId" | "format" | "side0" | "side1" | "now">) {
  const belt = c.beltId;
  if (!belt) return;
  if (!activeBelts().includes(belt)) throw new RuleError("That belt is not in play");
  const tag = belt.startsWith("tag");
  if (tag && c.format !== "tag") throw new RuleError("Tag belts are won in tag matches");
  if (!tag && c.format !== "singles") throw new RuleError("That belt is won in a singles match");

  const holders = getStandings(db, { asOf: iso(c.now ?? new Date()) }).holders[belt];
  if (holders && !sameSet(holders, c.side1)) {
    throw new RuleError(`That belt is held by ${holders.map((h) => `@${h}`).join(" and ")}. A title challenge goes to the holder`);
  }
  const rematch = canChallengeForBelt({ belt, challengers: c.side0, records: titleRecords(db, belt), config: rules });
  if (!rematch.eligible) throw new RuleError(rematch.reason ?? "The rematch rule blocks that challenge");
}

export function createChallenge(db: Db, c: NewChallenge): number {
  let discourseUrl: string;
  if (!c.discourseUrl && !rules.requireChallenge) {
    discourseUrl = `${NO_POST}${randomUUID()}`;
  } else {
    try {
      const url = new URL(c.discourseUrl ?? "");
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error();
      discourseUrl = c.discourseUrl as string;
    } catch {
      throw new RuleError("A challenge needs the URL of its Discourse post");
    }
  }
  checkSides(db, c.format, c.side0, c.side1);
  checkTagFormat(c.format, c.tagFormat);
  if (!c.side0.includes(c.createdBy)) throw new RuleError("Only the challenging side can post a challenge");
  if (c.forced && !c.deadlineAt) throw new RuleError("A forced challenge needs a deadline");
  checkBeltChallenge(db, c);

  return db.transaction((tx) => {
    if (tx.select().from(challenges).where(eq(challenges.discourseUrl, discourseUrl)).get()) {
      throw new RuleError("That Discourse post is already a challenge");
    }
    const row = tx
      .insert(challenges)
      .values({
        discourseUrl, postedAt: c.postedAt, format: c.format,
        beltId: c.beltId ?? null, tagFormat: c.tagFormat ?? null, forced: c.forced ?? false, deadlineAt: c.deadlineAt ?? null,
        createdBy: c.createdBy,
      })
      .returning({ id: challenges.id })
      .get();
    c.side0.forEach((u) => tx.insert(challengePlayers).values({ challengeId: row.id, username: u, side: 0 }).run());
    c.side1.forEach((u) => tx.insert(challengePlayers).values({ challengeId: row.id, username: u, side: 1 }).run());
    const what = c.beltId ? "a title match" : c.format === "tag" ? "a tag match" : "a match";
    queueEmail(tx, {
      to: c.side1, now: c.now ?? new Date(),
      subject: `${names(c.side0)} challenged you`,
      lines: [`${names(c.side0)} challenged ${names(c.side1)} to ${what}.`, "", "Accept or decline here:", "/challenges"],
    });
    return row.id;
  });
}

/** Why the declining rule stops this player from declining, or null when they may decline. */
function declineBlockedReason(db: Db, challengeId: number, by: string, now: string): string | null {
  const { mode, topN, spotsBelow } = rules.declining;
  if (mode === "optional") return null;
  const rankOf = new Map(getStandings(db, { asOf: now }).players.map((p) => [p.username, p.rank]));
  const mine = rankOf.get(by) ?? null;
  if (mine === null) return null;
  if (mode === "top_n_cannot_decline") {
    return mine <= topN ? `You are ranked #${mine}. The top ${topN} can't decline a challenge` : null;
  }
  const challengers = db.select().from(challengePlayers)
    .where(and(eq(challengePlayers.challengeId, challengeId), eq(challengePlayers.side, 0))).all();
  const near = challengers.some((c) => {
    const theirs = rankOf.get(c.username) ?? null;
    return theirs !== null && theirs > mine && theirs - mine <= spotsBelow;
  });
  return near ? `You can't decline a challenger ranked within ${spotsBelow} spots below you` : null;
}

/** The challenged side accepts or declines. Only an open challenge can be answered. */
export function respondToChallenge(
  db: Db,
  args: { challengeId: number; by: string; response: "accepted" | "declined"; now: Date | string },
) {
  db.transaction((tx) => {
    const ch = tx.select().from(challenges).where(eq(challenges.id, args.challengeId)).get();
    if (!ch) throw new RuleError("No such challenge");
    if (ch.status !== "open") throw new RuleError(`Challenge is already ${ch.status}`);
    const challenged = tx
      .select()
      .from(challengePlayers)
      .where(and(eq(challengePlayers.challengeId, ch.id), eq(challengePlayers.side, 1)))
      .all()
      .map((r) => r.username);
    if (!challenged.includes(args.by)) throw new RuleError("Only the challenged side can respond");
    if (args.response === "declined") {
      const blocked = declineBlockedReason(db, ch.id, args.by, iso(args.now));
      if (blocked) throw new RuleError(blocked);
      const { declines, windowDays } = rules.antiGaming.duckingLimit;
      const since = new Date(new Date(iso(args.now)).getTime() - windowDays * 24 * 60 * 60 * 1000).toISOString();
      // The database does not record which partner declined, so a tag decline counts for the whole side.
      const recent = tx
        .select({ id: challenges.id })
        .from(challenges)
        .innerJoin(challengePlayers, eq(challengePlayers.challengeId, challenges.id))
        .where(and(
          eq(challenges.status, "declined"), gt(challenges.respondedAt, since),
          eq(challengePlayers.side, 1), eq(challengePlayers.username, args.by),
        ))
        .all().length;
      if (recent >= declines) {
        throw new RuleError(`You have declined ${declines} challenges in ${windowDays} days, so you have to accept this one`);
      }
    }
    tx.update(challenges)
      .set({ status: args.response, respondedAt: iso(args.now) })
      .where(eq(challenges.id, ch.id))
      .run();
    const challengers = tx.select().from(challengePlayers)
      .where(and(eq(challengePlayers.challengeId, ch.id), eq(challengePlayers.side, 0))).all().map((r) => r.username);
    queueEmail(tx, {
      to: challengers, now: args.now,
      subject: `${names(challenged)} ${args.response} your challenge`,
      lines: args.response === "accepted"
        ? [`${names(challenged)} accepted your challenge. Play it, then report the result here:`, "/report"]
        : [`${names(challenged)} declined your challenge.`, "", "All challenges:", "/challenges"],
    });
  });
}

/** The challenging side takes back a challenge nobody has answered yet. */
export function withdrawChallenge(db: Db, args: { challengeId: number; by: string; now: Date | string }) {
  db.transaction((tx) => {
    const ch = tx.select().from(challenges).where(eq(challenges.id, args.challengeId)).get();
    if (!ch) throw new RuleError("No such challenge");
    if (ch.status !== "open") throw new RuleError(`Challenge is already ${ch.status}`);
    const challenging = tx.select().from(challengePlayers)
      .where(and(eq(challengePlayers.challengeId, ch.id), eq(challengePlayers.side, 0))).all().map((r) => r.username);
    if (!challenging.includes(args.by) && args.by !== COMMISSIONER) {
      throw new RuleError("Only the challenging side can withdraw it");
    }
    tx.update(challenges).set({ status: "withdrawn", respondedAt: iso(args.now) }).where(eq(challenges.id, ch.id)).run();
  });
}

// ---------------------------------------------------------------------------
// Reporting and confirming results
// ---------------------------------------------------------------------------

export interface NewMatch {
  /** Optional unless rules.requireChallenge. Without one, side1 of a title match is the holders. */
  challengeId?: number;
  format: Format;
  beltId?: BeltId;
  tagFormat?: TagFormat;
  course?: string;
  playedAt: string;
  result: MatchResult;
  margin?: string;
  forfeit?: "forfeit" | "missed_defense";
  /** Required when a belt is on the line (unless it ended by forfeit). */
  scorecardPath?: string;
  side0: string[];
  side1: string[];
  reportedBy: string;
  now: Date | string;
}

/**
 * Reports a result. Under "post_then_dispute" it counts at once. Under "all_confirm" the
 * reporter's own confirmation is recorded and the rest must confirm.
 */
export function reportMatch(db: Db, m: NewMatch): number {
  checkSides(db, m.format, m.side0, m.side1);
  const isCommissioner = m.reportedBy === COMMISSIONER;
  if (![...m.side0, ...m.side1].includes(m.reportedBy) && !isCommissioner) {
    throw new RuleError("Only a player in the match can report it");
  }
  if (m.forfeit === "missed_defense") {
    if (!isCommissioner) throw new RuleError("Only the Commissioner can record a missed defense");
    if (!m.beltId) throw new RuleError("A missed defense is for a belt");
  } else if (m.challengeId === undefined) {
    if (rules.requireChallenge) throw new RuleError("Every ranked match needs its Discourse challenge. No post, no points");
    checkBeltChallenge(db, { beltId: m.beltId, format: m.format, side0: m.side0, side1: m.side1, now: m.now });
  }
  checkTagFormat(m.format, m.tagFormat);
  if (m.beltId && !m.forfeit && !m.scorecardPath) {
    throw new RuleError("Title matches need a scorecard photo");
  }
  if (m.beltId && m.beltId.startsWith("tag") && m.format !== "tag") {
    throw new RuleError("Tag belts are won in tag matches");
  }

  return db.transaction((tx) => {
    if (m.challengeId !== undefined) {
      const ch = tx.select().from(challenges).where(eq(challenges.id, m.challengeId)).get();
      if (!ch) throw new RuleError("No such challenge");
      if (ch.status !== "accepted") throw new RuleError(`Challenge is ${ch.status}, not accepted`);
      if (ch.format !== m.format) throw new RuleError("Match format does not match the challenge");
      if ((ch.beltId ?? undefined) !== m.beltId) throw new RuleError("Belt does not match the challenge");
      const rows = tx.select().from(challengePlayers).where(eq(challengePlayers.challengeId, ch.id)).all();
      const side = (n: number) => rows.filter((r) => r.side === n).map((r) => r.username);
      if (!sameSet(side(0), m.side0) || !sameSet(side(1), m.side1)) {
        throw new RuleError("Players do not match the challenge");
      }
      tx.update(challenges).set({ status: "played" }).where(eq(challenges.id, ch.id)).run();
    }

    const now = iso(m.now);
    const row = tx
      .insert(matches)
      .values({
        challengeId: m.challengeId ?? null, format: m.format, beltId: m.beltId ?? null,
        tagFormat: m.tagFormat ?? null,
        course: m.course ?? null, playedAt: m.playedAt, result: m.result, margin: m.margin ?? null,
        forfeit: m.forfeit ?? null, scorecardPath: m.scorecardPath ?? null,
        reportedBy: m.reportedBy, reportedAt: now,
      })
      .returning({ id: matches.id })
      .get();
    const add = (u: string, side: number) =>
      tx
        .insert(matchPlayers)
        .values({ matchId: row.id, username: u, side, confirmedAt: u === m.reportedBy ? now : null })
        .run();
    m.side0.forEach((u) => add(u, 0));
    m.side1.forEach((u) => add(u, 1));

    // A Commissioner-entered missed defense has no one to confirm it.
    if (m.forfeit === "missed_defense") {
      tx.update(matches).set({ confirmedAt: now, forceConfirmedBy: m.reportedBy }).where(eq(matches.id, row.id)).run();
      tx.insert(auditLog).values({
        at: now, actor: m.reportedBy, action: "record_missed_defense", targetType: "match",
        targetId: String(row.id), detail: JSON.stringify({ belt: m.beltId }),
      }).run();
    } else if (rules.verification.mode === "post_then_dispute") {
      tx.update(matches).set({ confirmedAt: now }).where(eq(matches.id, row.id)).run();
    } else {
      settleConfirmation(tx, row.id, now);
    }
    if (m.forfeit !== "missed_defense") {
      const line = m.result === "halved"
        ? `${names(m.side0)} and ${names(m.side1)} halved`
        : `${names(m.result === "side0" ? m.side0 : m.side1)} beat ${names(m.result === "side0" ? m.side1 : m.side0)}${m.forfeit ? " by forfeit" : m.margin ? ` ${m.margin}` : ""}`;
      const posted = rules.verification.mode === "post_then_dispute";
      queueEmail(tx, {
        to: [...m.side0, ...m.side1].filter((u) => u !== m.reportedBy), now,
        subject: `@${m.reportedBy} reported a result for your match`,
        lines: [
          `@${m.reportedBy} reported: ${line}${m.beltId ? " (title match)" : ""}, played ${etDayOf(m.playedAt)}.`,
          posted
            ? `It counts now. If it is wrong, you have until ${etDayOf(disputeDeadline(now))} to dispute it here:`
            : "It counts once everyone in the match confirms it. Confirm it here:",
          "/report",
        ],
      });
    }
    return row.id;
  });
}

/** Marks the match confirmed once every player has confirmed. */
function settleConfirmation(db: DbLike, matchId: number, now: string) {
  const rows = db.select().from(matchPlayers).where(eq(matchPlayers.matchId, matchId)).all();
  if (rows.every((r) => r.confirmedAt)) {
    db.update(matches).set({ confirmedAt: now }).where(eq(matches.id, matchId)).run();
  }
}

export function confirmMatch(db: Db, args: { matchId: number; by: string; now: Date | string }) {
  db.transaction((tx) => {
    const m = tx.select().from(matches).where(eq(matches.id, args.matchId)).get();
    if (!m) throw new RuleError("No such match");
    if (m.voidedAt) throw new RuleError("Match was voided");
    const mine = tx
      .select()
      .from(matchPlayers)
      .where(and(eq(matchPlayers.matchId, m.id), eq(matchPlayers.username, args.by)))
      .get();
    if (!mine) throw new RuleError("Only a player in the match can confirm it");
    if (mine.confirmedAt) throw new RuleError("You already confirmed this result");
    const now = iso(args.now);
    tx.update(matchPlayers)
      .set({ confirmedAt: now })
      .where(and(eq(matchPlayers.matchId, m.id), eq(matchPlayers.username, args.by)))
      .run();
    settleConfirmation(tx, m.id, now);
  });
}

/** When the window to dispute a result closes. */
export function disputeDeadline(reportedAt: string): string {
  return new Date(new Date(reportedAt).getTime() + rules.verification.disputeDays * DAY_MS).toISOString();
}

/** Another player in the match says the result is wrong. It keeps counting until the Commissioner rules. */
export function disputeMatch(db: Db, args: { matchId: number; by: string; reason: string; now: Date | string }) {
  const reason = args.reason.trim();
  if (!reason) throw new RuleError("Say what is wrong with the result");
  if (reason.length > 500) throw new RuleError("Keep the reason under 500 characters");
  db.transaction((tx) => {
    const m = tx.select().from(matches).where(eq(matches.id, args.matchId)).get();
    if (!m) throw new RuleError("No such match");
    if (m.voidedAt) throw new RuleError("Match was voided");
    if (m.forfeit === "missed_defense") throw new RuleError("A missed defense is the Commissioner's call");
    const mine = tx.select().from(matchPlayers)
      .where(and(eq(matchPlayers.matchId, m.id), eq(matchPlayers.username, args.by))).get();
    if (!mine) throw new RuleError("Only a player in the match can dispute it");
    if (m.reportedBy === args.by) throw new RuleError("You reported this result. Ask the Commissioner to fix it");
    if (m.disputedAt) throw new RuleError(m.disputeRuling ? "The Commissioner already ruled on this result" : "This result is already disputed");
    const now = iso(args.now);
    if (Date.parse(now) > Date.parse(disputeDeadline(m.reportedAt))) {
      throw new RuleError(`The ${rules.verification.disputeDays} days to dispute this result are over`);
    }
    tx.update(matches).set({ disputedAt: now, disputedBy: args.by, disputeReason: reason }).where(eq(matches.id, m.id)).run();
    toCommissioner(tx, {
      now, subject: `@${args.by} disputed a result`,
      lines: [`@${args.by} disputed the result @${m.reportedBy} reported (match #${m.id}):`, reason, "", "Rule on it here:", "/commissioner"],
    });
  });
}

// ---------------------------------------------------------------------------
// Commissioner actions (all audit-logged)
// ---------------------------------------------------------------------------

function requireCommissioner(actor: string) {
  if (actor !== COMMISSIONER) throw new RuleError("Only the Commissioner can do that");
}

function audit(db: DbLike, a: { at: string; actor: string; action: string; targetType: string; targetId: number | string; detail: unknown }) {
  db.insert(auditLog)
    .values({ at: a.at, actor: a.actor, action: a.action, targetType: a.targetType, targetId: String(a.targetId), detail: JSON.stringify(a.detail) })
    .run();
}

export function voidMatch(db: Db, args: { matchId: number; actor: string; reason: string; now: Date | string }) {
  requireCommissioner(args.actor);
  if (!args.reason.trim()) throw new RuleError("A void needs a reason");
  db.transaction((tx) => {
    const m = tx.select().from(matches).where(eq(matches.id, args.matchId)).get();
    if (!m) throw new RuleError("No such match");
    if (m.voidedAt) throw new RuleError("Match is already voided");
    const now = iso(args.now);
    tx.update(matches).set({ voidedAt: now, voidedBy: args.actor, voidReason: args.reason }).where(eq(matches.id, m.id)).run();
    audit(tx, { at: now, actor: args.actor, action: "void_match", targetType: "match", targetId: m.id, detail: { reason: args.reason } });
  });
}

/** The Commissioner's ruling on a disputed result: it stands (after any edit), or it is voided. */
export function ruleOnDispute(
  db: Db,
  args: { matchId: number; actor: string; ruling: "stands" | "void"; reason: string; now: Date | string },
) {
  requireCommissioner(args.actor);
  if (args.ruling !== "stands" && args.ruling !== "void") throw new RuleError("A ruling is stands or void");
  if (!args.reason.trim()) throw new RuleError("A ruling needs a reason");
  db.transaction((tx) => {
    const m = tx.select().from(matches).where(eq(matches.id, args.matchId)).get();
    if (!m) throw new RuleError("No such match");
    if (!m.disputedAt) throw new RuleError("That result is not disputed");
    if (m.disputeRuling) throw new RuleError("That dispute already has a ruling");
    const now = iso(args.now);
    tx.update(matches)
      .set({
        disputeRuling: args.ruling, disputeRuledAt: now,
        ...(args.ruling === "void" && !m.voidedAt ? { voidedAt: now, voidedBy: args.actor, voidReason: args.reason } : {}),
      })
      .where(eq(matches.id, m.id)).run();
    queueEmail(tx, {
      to: tx.select().from(matchPlayers).where(eq(matchPlayers.matchId, m.id)).all().map((r) => r.username), now,
      subject: args.ruling === "stands" ? "Dispute ruling: the result stands" : "Dispute ruling: the match is void",
      lines: [
        `The Commissioner ruled on the result @${m.disputedBy} disputed (match #${m.id}): ${args.ruling === "stands" ? "it stands" : "the match is void and no longer counts"}.`,
        `His reason: ${args.reason.trim()}`, "", "The rankings:", "/rankings",
      ],
    });
    audit(tx, { at: now, actor: args.actor, action: "rule_on_dispute", targetType: "match", targetId: m.id, detail: { ruling: args.ruling, reason: args.reason, disputedBy: m.disputedBy, dispute: m.disputeReason } });
  });
}

export function forceConfirmMatch(db: Db, args: { matchId: number; actor: string; reason: string; now: Date | string }) {
  requireCommissioner(args.actor);
  if (!args.reason.trim()) throw new RuleError("A force-confirm needs a reason");
  db.transaction((tx) => {
    const m = tx.select().from(matches).where(eq(matches.id, args.matchId)).get();
    if (!m) throw new RuleError("No such match");
    if (m.voidedAt) throw new RuleError("Match was voided");
    if (m.confirmedAt) throw new RuleError("Match is already confirmed");
    const now = iso(args.now);
    tx.update(matches).set({ confirmedAt: now, forceConfirmedBy: args.actor }).where(eq(matches.id, m.id)).run();
    audit(tx, { at: now, actor: args.actor, action: "force_confirm_match", targetType: "match", targetId: m.id, detail: { reason: args.reason } });
  });
}

export interface MatchEdit {
  result?: MatchResult;
  margin?: string | null;
  playedAt?: string;
  course?: string | null;
}

/** Edits a result. The log keeps the before and after values. */
export function editMatch(db: Db, args: { matchId: number; actor: string; reason: string; changes: MatchEdit; now: Date | string }) {
  requireCommissioner(args.actor);
  if (!args.reason.trim()) throw new RuleError("An edit needs a reason");
  db.transaction((tx) => {
    const m = tx.select().from(matches).where(eq(matches.id, args.matchId)).get();
    if (!m) throw new RuleError("No such match");
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(args.changes)) {
      if (v === undefined) continue;
      before[k] = m[k as keyof typeof m];
      after[k] = v;
    }
    if (!Object.keys(after).length) throw new RuleError("Nothing to change");
    tx.update(matches).set(args.changes).where(eq(matches.id, m.id)).run();
    audit(tx, { at: iso(args.now), actor: args.actor, action: "edit_match", targetType: "match", targetId: m.id, detail: { reason: args.reason, before, after } });
  });
}

export function recordVacate(db: Db, args: { belt: BeltId; players: string[]; actor: string; reason?: string; at: string }): number {
  requireCommissioner(args.actor);
  return db.transaction((tx) => {
    const row = tx.insert(vacates).values({ at: args.at, beltId: args.belt, reason: args.reason ?? null }).returning({ id: vacates.id }).get();
    args.players.forEach((u) => tx.insert(vacatePlayers).values({ vacateId: row.id, username: u }).run());
    audit(tx, { at: args.at, actor: args.actor, action: "record_vacate", targetType: "vacate", targetId: row.id, detail: { belt: args.belt, players: args.players } });
    return row.id;
  });
}

/** Changes a player's display name or home region. Logged with before and after. */
export function setPlayerProfile(
  db: Db,
  args: { username: string; displayName?: string; region?: string | null; actor: string; now: Date | string },
) {
  requireCommissioner(args.actor);
  db.transaction((tx) => {
    const p = tx.select().from(players).where(eq(players.username, args.username)).get();
    if (!p) throw new RuleError("Unknown player");
    const changes: { displayName?: string; region?: string | null } = {};
    if (args.displayName !== undefined) {
      const name = args.displayName.trim();
      if (!name || name.length > 60) throw new RuleError("A display name is 1 to 60 characters");
      if (name !== p.displayName) changes.displayName = name;
    }
    if (args.region !== undefined && args.region !== p.region) {
      if (args.region !== null && !isRegion(args.region)) throw new RuleError("Unknown region");
      changes.region = args.region;
    }
    if (!Object.keys(changes).length) return;
    const before: Record<string, unknown> = {};
    for (const k of Object.keys(changes)) before[k] = p[k as keyof typeof p];
    tx.update(players).set(changes).where(eq(players.username, p.username)).run();
    audit(tx, { at: iso(args.now), actor: args.actor, action: "set_player_profile", targetType: "player", targetId: p.username, detail: { before, after: changes } });
  });
}

/** The champ missed a World defense. The contender is the winner; points follow config.missedDefense. */
export function recordMissedDefense(
  db: Db,
  args: { belt: BeltId; contender: string; playedAt: string; actor: string; now: Date | string },
): number {
  requireCommissioner(args.actor);
  const holders = getStandings(db, { asOf: iso(args.now) }).holders[args.belt];
  if (!holders) throw new RuleError("That belt is vacant, so there is no defense to miss");
  if (holders.includes(args.contender)) throw new RuleError("The contender can't be the champ");
  return reportMatch(db, {
    format: holders.length === 2 ? "tag" : "singles", beltId: args.belt, forfeit: "missed_defense",
    playedAt: args.playedAt, result: "side0", side0: [args.contender], side1: holders,
    reportedBy: args.actor, now: args.now,
  });
}

/** The current holders give up a belt. It counts as a title loss for them, and the belt is vacant. */
export function vacateBelt(db: Db, args: { belt: BeltId; reason?: string; actor: string; now: Date | string }): number {
  requireCommissioner(args.actor);
  const holders = getStandings(db, { asOf: iso(args.now) }).holders[args.belt];
  if (!holders) throw new RuleError("That belt is already vacant");
  return recordVacate(db, { belt: args.belt, players: holders, actor: args.actor, reason: args.reason, at: iso(args.now) });
}
