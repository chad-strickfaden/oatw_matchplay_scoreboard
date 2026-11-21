import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** All timestamps are UTC, stored as ISO-8601 strings. Display in America/New_York. */

export const players = sqliteTable("players", {
  /** Discourse username is the identity. */
  username: text("username").primaryKey(),
  displayName: text("display_name").notNull(),
  /** northeast | southwest | central | northwest | southeast. Null until confirmed. */
  region: text("region"),
  /** Official GHIN Handicap Index, locked on the 1st of each month. Null until entered. */
  handicapIndexTenths: integer("handicap_index_tenths"),
});

export const belts = sqliteTable("belts", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** 1 for singles belts, 2 for tag belts. */
  holderCount: integer("holder_count").notNull(),
  sortOrder: integer("sort_order").notNull(),
});

/** One row per reign. A reign with no endedAt is the current one. */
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
