import type { MatchResult, TagFormat } from "@/db/matches";
import { parseReportFields, type ReportField } from "./reportForm";

/** Raw fields from the quick report form. Only the opponent and the outcome are required. */
export interface QuickFields {
  /** singles | tag */
  format: string;
  partner: string;
  opp1: string;
  opp2: string;
  /** won | lost | halved, from the reporter's point of view. */
  outcome: string;
  /** Belt id when a title was on the line, else "". */
  belt: string;
  /** best_ball | alt_shot, tag matches only. */
  tagFormat: string;
  playedOn: string;
  margin: string;
  course: string;
  forfeit: string;
}

export type QuickField = keyof QuickFields | ReportField | "form";

export interface QuickContext {
  viewer: string;
  /** Belts in play and who holds each now. A belt with no entry is vacant. */
  belts: Record<string, string[] | undefined>;
  nowMs: number;
  today: string;
  hasScorecard: boolean;
}

export interface ParsedQuickReport {
  format: "singles" | "tag";
  beltId?: string;
  tagFormat?: TagFormat;
  /** For a title match side1 is the holders; otherwise side0 is the reporter's side. */
  side0: string[];
  side1: string[];
  result: MatchResult;
  playedAt: string;
  margin?: string;
  course?: string;
  forfeit?: "forfeit";
}

export type QuickParse =
  | { ok: true; value: ParsedQuickReport }
  | { ok: false; errors: Partial<Record<QuickField, string>> };

const same = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join("\n") === [...b].sort().join("\n");

/** The belt these two sides could be playing for: one side holds it, or it is vacant. Null if none. */
export function beltOnOffer(
  format: string,
  mine: string[],
  theirs: string[],
  belts: Record<string, string[] | undefined>,
): { beltId: string; holders: "mine" | "theirs" | "vacant" } | null {
  const beltId = format === "tag" ? "tag" : "world";
  if (!(beltId in belts)) return null;
  const holders = belts[beltId];
  if (!holders) return { beltId, holders: "vacant" };
  if (same(holders, mine)) return { beltId, holders: "mine" };
  if (same(holders, theirs)) return { beltId, holders: "theirs" };
  return null;
}

export function parseQuickReport(f: QuickFields, ctx: QuickContext): QuickParse {
  const errors: Partial<Record<QuickField, string>> = {};
  const format = f.format === "tag" ? "tag" : "singles";
  if (f.format !== "tag" && f.format !== "singles" && f.format !== "") errors.format = "Pick singles or tag team";
  const tag = format === "tag";

  const partner = f.partner.trim();
  const opp1 = f.opp1.trim();
  const opp2 = f.opp2.trim();
  if (tag && !partner) errors.partner = "Pick your partner";
  if (!opp1) errors.opp1 = tag ? "Pick the first opponent" : "Pick who you played";
  if (tag && !opp2) errors.opp2 = "Pick the second opponent";
  const mine = tag ? [ctx.viewer, partner] : [ctx.viewer];
  const theirs = tag ? [opp1, opp2] : [opp1];
  const all = [...mine, ...theirs].filter(Boolean);
  if (new Set(all).size !== all.length && !errors.partner && !errors.opp1 && !errors.opp2) {
    errors.form = "A player can only appear once";
  }

  if (f.outcome !== "won" && f.outcome !== "lost" && f.outcome !== "halved") errors.outcome = "Say who won";

  let tagFormat: TagFormat | undefined;
  if (tag && f.tagFormat) {
    if (f.tagFormat === "best_ball" || f.tagFormat === "alt_shot") tagFormat = f.tagFormat;
    else errors.tagFormat = "Pick best ball or alternate shot";
  }

  const belt = f.belt.trim();
  let mineIsSide0 = true;
  if (belt) {
    const offer = beltOnOffer(format, mine, theirs, ctx.belts);
    if (!offer || offer.beltId !== belt) errors.belt = "That belt wasn't on the line: neither side holds it";
    else if (offer.holders === "mine") mineIsSide0 = false;
    if (tag && !tagFormat && !errors.tagFormat) errors.tagFormat = "Say which format the challengers picked";
  }

  // The date defaults to today; everything else in the shared fields is optional.
  const shared = parseReportFields(
    { playedOn: f.playedOn.trim() || ctx.today, result: "side0", margin: f.margin, course: f.course, forfeit: f.forfeit },
    { beltId: belt || null, postedAt: null },
    ctx.nowMs,
    ctx.hasScorecard,
  );
  if (!shared.ok) Object.assign(errors, shared.errors);
  if (f.forfeit === "forfeit" && f.outcome === "halved") errors.outcome = "A forfeit has a winner";

  if (Object.keys(errors).length > 0 || !shared.ok) return { ok: false, errors };

  const iWon = f.outcome === "won";
  const result: MatchResult = f.outcome === "halved" ? "halved" : iWon === mineIsSide0 ? "side0" : "side1";
  const { playedAt, margin, course, forfeit } = shared.value;
  return {
    ok: true,
    value: {
      format,
      ...(belt ? { beltId: belt } : {}),
      ...(tagFormat ? { tagFormat } : {}),
      side0: mineIsSide0 ? mine : theirs,
      side1: mineIsSide0 ? theirs : mine,
      result, playedAt,
      ...(margin ? { margin } : {}),
      ...(course ? { course } : {}),
      ...(forfeit ? { forfeit } : {}),
    },
  };
}
