import { eq } from "drizzle-orm";
import { COMMISSIONER } from "@/config/people";
import {
  isTemplateId, matchLabel, MAX_TEMPLATE_LENGTH, mentions, renderTemplate, TEMPLATE_IDS, TEMPLATES, unknownPlaceholders,
  type TemplateId,
} from "@/domain/messages";
import { resultLine } from "@/domain/reportForm";
import type { Db } from "./client";
import { getStandings } from "./engineData";
import { RuleError } from "./matches";
import { auditLog, belts, challengePlayers, challenges, matchPlayers, matches, messageTemplates, vacatePlayers, vacates } from "./schema";

const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", dateStyle: "medium" });

/** The wording in use: the Commissioner's edit when there is one, otherwise the default. */
export function getTemplate(db: Db, id: TemplateId): string {
  return db.select().from(messageTemplates).where(eq(messageTemplates.id, id)).get()?.body ?? TEMPLATES[id].default;
}

export function listTemplates(db: Db): { id: TemplateId; body: string; edited: boolean }[] {
  const saved = new Map(db.select().from(messageTemplates).all().map((r) => [r.id, r.body]));
  return TEMPLATE_IDS.map((id) => ({ id, body: saved.get(id) ?? TEMPLATES[id].default, edited: saved.has(id) }));
}

/** Saves a template. A null body puts the default back. Logged. */
export function setTemplate(db: Db, args: { id: string; body: string | null; actor: string; now: Date | string }) {
  if (args.actor !== COMMISSIONER) throw new RuleError("Only the Commissioner can do that");
  const { id } = args;
  if (!isTemplateId(id)) throw new RuleError("Unknown template");
  const body = args.body === null ? null : args.body.replace(/\r\n/g, "\n").trim();
  if (body !== null) {
    if (!body) throw new RuleError("A template can't be empty. Use Reset to go back to the default");
    if (body.length > MAX_TEMPLATE_LENGTH) throw new RuleError(`A template is at most ${MAX_TEMPLATE_LENGTH} characters`);
    const unknown = unknownPlaceholders(id, body);
    if (unknown.length) throw new RuleError(`${TEMPLATES[id].label} has no placeholder ${unknown.map((u) => `{${u}}`).join(", ")}`);
  }
  const at = typeof args.now === "string" ? args.now : args.now.toISOString();
  db.transaction((tx) => {
    const before = tx.select().from(messageTemplates).where(eq(messageTemplates.id, id)).get()?.body ?? null;
    if (body === null) tx.delete(messageTemplates).where(eq(messageTemplates.id, id)).run();
    else {
      tx.insert(messageTemplates).values({ id, body, updatedAt: at, updatedBy: args.actor })
        .onConflictDoUpdate({ target: messageTemplates.id, set: { body, updatedAt: at, updatedBy: args.actor } }).run();
    }
    tx.insert(auditLog).values({
      at, actor: args.actor, action: "set_template", targetType: "template", targetId: id,
      detail: JSON.stringify({ before, after: body }),
    }).run();
  });
}

const beltName = (db: Db, id: string) => db.select().from(belts).where(eq(belts.id, id)).get()?.name ?? id;
const side = (rows: { username: string; side: number }[], n: number) => rows.filter((r) => r.side === n).map((r) => r.username);

/** The Discourse text for a posted challenge. Null when there is no such challenge. */
export function challengeMessage(db: Db, challengeId: number, baseUrl: string): string | null {
  const c = db.select().from(challenges).where(eq(challenges.id, challengeId)).get();
  if (!c) return null;
  const rows = db.select().from(challengePlayers).where(eq(challengePlayers.challengeId, c.id)).all();
  const values = {
    challengers: mentions(side(rows, 0)), opponents: mentions(side(rows, 1)), match: matchLabel(c.format, c.tagFormat),
    belt: c.beltId ? beltName(db, c.beltId) : "", link: `${baseUrl}/challenges`,
  };
  return renderTemplate(getTemplate(db, c.beltId ? "title_challenge" : "challenge"), values);
}

/** The Discourse text for a posted result or a recorded missed defense. */
export function matchMessage(db: Db, matchId: number, baseUrl: string): string | null {
  const m = db.select().from(matches).where(eq(matches.id, matchId)).get();
  if (!m || m.voidedAt) return null;
  const rows = db.select().from(matchPlayers).where(eq(matchPlayers.matchId, m.id)).all();
  const [s0, s1] = [side(rows, 0), side(rows, 1)];
  const date = day.format(new Date(m.playedAt));
  const belt = m.beltId ? beltName(db, m.beltId) : "";
  if (m.forfeit === "missed_defense") {
    return renderTemplate(getTemplate(db, "missed_defense"), { champ: mentions(s1), contender: mentions(s0), belt, date, link: `${baseUrl}/` });
  }
  const values: Record<string, string> = {
    result: resultLine(mentions(s0), mentions(s1), m.result, m.margin, m.forfeit),
    where: m.course ? ` at ${m.course}` : "", date,
  };
  if (!m.beltId) return renderTemplate(getTemplate(db, "result"), { ...values, link: `${baseUrl}/rankings` });
  const holders = getStandings(db, { asOf: new Date(Math.max(Date.now(), Date.parse(m.reportedAt))).toISOString() }).holders[m.beltId];
  return renderTemplate(getTemplate(db, "title_result"), {
    ...values, belt, champion: holders ? mentions(holders) : "vacant", link: `${baseUrl}/`,
  });
}

/** The Discourse text for a vacated belt. */
export function vacateMessage(db: Db, vacateId: number, baseUrl: string): string | null {
  const v = db.select().from(vacates).where(eq(vacates.id, vacateId)).get();
  if (!v) return null;
  const holders = db.select().from(vacatePlayers).where(eq(vacatePlayers.vacateId, v.id)).all().map((r) => r.username);
  return renderTemplate(getTemplate(db, "vacated"), {
    holders: mentions(holders), belt: beltName(db, v.beltId), reason: v.reason ? ` (${v.reason})` : "", link: `${baseUrl}/`,
  });
}
