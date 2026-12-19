import { integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/** All timestamps are UTC, stored as ISO-8601 strings. Display in America/New_York. */

export const players = sqliteTable("players", {
  /** Discourse username is the identity. */
  username: text("username").primaryKey(),
  displayName: text("display_name").notNull(),
  /** northeast | southwest | central | northwest | southeast. Null until confirmed. */
  region: text("region"),
  /** Official GHIN Handicap Index, locked on the 1st of each month. Null until entered. */
  handicapIndexTenths: integer("handicap_index_tenths"),
  /**
   * pending | approved | declined | inactive. A first login signs a group member up as pending;
   * only approved players can play. Seeded and pre-existing players are approved.
   */
  status: text("status").notNull().default("approved"),
  signedUpAt: text("signed_up_at"),
  /** The Commissioner's note on the fee, e.g. "Venmo 12/20". */
  paidNote: text("paid_note"),
  /** light | dark. Null follows the device's setting. */
  theme: text("theme"),
  /** Where the player wants notifications sent. His own to set; null until he enters one. */
  email: text("email"),
  /** Set when he opens the link emailed to `email`. Notifications only go to a confirmed address. */
  emailConfirmedAt: text("email_confirmed_at"),
  /** The secret in that link. Null once used, or when there is no address. */
  emailToken: text("email_token"),
});

export const belts = sqliteTable("belts", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** 1 for singles belts, 2 for tag belts. */
  holderCount: integer("holder_count").notNull(),
  sortOrder: integer("sort_order").notNull(),
});

/** One row per reign. A reign with no endedAt is the current one. */
/**
 * NOTE: the belt board no longer reads this. Reigns are rebuilt by replaying confirmed matches
 * (see Standings.reigns), so voids and edits can never leave them stale. Only the seed writes here.
 */
export const reigns = sqliteTable("reigns", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  beltId: text("belt_id")
    .notNull()
    .references(() => belts.id),
  startedAt: text("started_at").notNull(),
  endedAt: text("ended_at"),
  defenses: integer("defenses").notNull().default(0),
  wonHow: text("won_how").notNull(),
  lostHow: text("lost_how"),
});

/** Holders of a reign: one row for singles belts, two for tag belts. */
export const reignHolders = sqliteTable(
  "reign_holders",
  {
    reignId: integer("reign_id")
      .notNull()
      .references(() => reigns.id),
    username: text("username")
      .notNull()
      .references(() => players.username),
  },
  (t) => [primaryKey({ columns: [t.reignId, t.username] })],
);

// ---------------------------------------------------------------------------
// Challenges and matches
// ---------------------------------------------------------------------------

/**
 * A challenge posted on the Discourse board. No post, no points: ranked matches
 * hang off a challenge, and every challenge stores its post URL.
 * Status: open | accepted | declined | expired | withdrawn | played
 */
export const challenges = sqliteTable(
  "challenges",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    discourseUrl: text("discourse_url").notNull(),
    /** Deadlines start from the post time. */
    postedAt: text("posted_at").notNull(),
    /** singles | tag | dual */
    format: text("format").notNull(),
    /** Belt on the line, if any. */
    beltId: text("belt_id").references(() => belts.id),
    /** best_ball | alt_shot. The challengers pick it for a tag match. */
    tagFormat: text("tag_format"),
    status: text("status").notNull().default("open"),
    respondedAt: text("responded_at"),
    /** A forced challenge must be played by this time. */
    forced: integer("forced", { mode: "boolean" }).notNull().default(false),
    deadlineAt: text("deadline_at"),
    createdBy: text("created_by")
      .notNull()
      .references(() => players.username),
  },
  (t) => [uniqueIndex("challenges_discourse_url").on(t.discourseUrl)],
);

/** side 0 is the challenging side, side 1 the challenged. */
export const challengePlayers = sqliteTable(
  "challenge_players",
  {
    challengeId: integer("challenge_id")
      .notNull()
      .references(() => challenges.id),
    username: text("username")
      .notNull()
      .references(() => players.username),
    side: integer("side").notNull(),
  },
  (t) => [primaryKey({ columns: [t.challengeId, t.username] })],
);

/**
 * A played match. Under rules.verification "post_then_dispute" it counts as soon as it is
 * reported, and another player in it can dispute it for a limited time; it keeps counting until
 * the Commissioner rules. Under "all_confirm" it counts once every player has confirmed (or the
 * Commissioner force-confirms). Voided matches never count.
 */
export const matches = sqliteTable("matches", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  challengeId: integer("challenge_id").references(() => challenges.id),
  /** singles | tag | dual */
  format: text("format").notNull(),
  /** Belt on the line, if any. */
  beltId: text("belt_id").references(() => belts.id),
  /** best_ball | alt_shot, for tag matches. */
  tagFormat: text("tag_format"),
  course: text("course"),
  playedAt: text("played_at").notNull(),
  /** side0 | side1 | halved */
  result: text("result").notNull(),
  /** For example "2&1" or "1 up". */
  margin: text("margin"),
  /** forfeit | missed_defense */
  forfeit: text("forfeit"),
  /** Required for title matches. Path or URL of the uploaded photo. */
  scorecardPath: text("scorecard_path"),
  reportedBy: text("reported_by")
    .notNull()
    .references(() => players.username),
  reportedAt: text("reported_at").notNull(),
  /** When the result started to count: at report time, when every player confirmed, or on force-confirm. Null = scores nothing. */
  confirmedAt: text("confirmed_at"),
  forceConfirmedBy: text("force_confirmed_by"),
  voidedAt: text("voided_at"),
  voidedBy: text("voided_by"),
  voidReason: text("void_reason"),
  /** A player in the match says the result is wrong. It stays posted until the Commissioner rules. */
  disputedAt: text("disputed_at"),
  disputedBy: text("disputed_by"),
  disputeReason: text("dispute_reason"),
  /** stands | void. Null while the dispute is open. */
  disputeRuling: text("dispute_ruling"),
  disputeRuledAt: text("dispute_ruled_at"),
});

export const matchPlayers = sqliteTable(
  "match_players",
  {
    matchId: integer("match_id")
      .notNull()
      .references(() => matches.id),
    username: text("username")
      .notNull()
      .references(() => players.username),
    side: integer("side").notNull(),
    /** This player's own confirmation of the result. */
    confirmedAt: text("confirmed_at"),
  },
  (t) => [primaryKey({ columns: [t.matchId, t.username] })],
);

/** A belt given up voluntarily. Counts as a title loss for the holders. */
export const vacates = sqliteTable("vacates", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  at: text("at").notNull(),
  beltId: text("belt_id")
    .notNull()
    .references(() => belts.id),
  reason: text("reason"),
});

export const vacatePlayers = sqliteTable(
  "vacate_players",
  {
    vacateId: integer("vacate_id")
      .notNull()
      .references(() => vacates.id),
    username: text("username")
      .notNull()
      .references(() => players.username),
  },
  (t) => [primaryKey({ columns: [t.vacateId, t.username] })],
);

/** Daily ranking snapshots. Upset bonuses and the anti-tanking rule read these back. */
export const rankSnapshots = sqliteTable(
  "rank_snapshots",
  {
    takenAt: text("taken_at").notNull(),
    username: text("username")
      .notNull()
      .references(() => players.username),
    rank: integer("rank").notNull(),
  },
  (t) => [primaryKey({ columns: [t.takenAt, t.username] })],
);

/** Every Commissioner action (void, edit, force-confirm, ...) is logged here. */
export const auditLog = sqliteTable("audit_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  at: text("at").notNull(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  /** JSON: reason, before/after values. */
  detail: text("detail"),
});

/** Commissioner edits to the copy-and-paste Discourse messages. No row means the default wording. */
export const messageTemplates = sqliteTable("message_templates", {
  id: text("id").primaryKey(),
  body: text("body").notNull(),
  updatedAt: text("updated_at").notNull(),
  updatedBy: text("updated_by").notNull(),
});

/**
 * Emails waiting to go out, and the ones already sent. Rows are written in the same transaction as
 * the event they announce; the mail tick sends them. Only players who entered an address get a row.
 */
export const outbox = sqliteTable("outbox", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** Set for reminders, so the same reminder is never queued twice. */
  dedupeKey: text("dedupe_key").unique(),
  toUsername: text("to_username").notNull(),
  toEmail: text("to_email").notNull(),
  subject: text("subject").notNull(),
  /** Plain text. A line starting with "/" is a path on this site; the sender makes it a full link. */
  body: text("body").notNull(),
  createdAt: text("created_at").notNull(),
  sentAt: text("sent_at"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
});
