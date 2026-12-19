import type { Format } from "@/engine/types";

export interface ChallengeFields {
  belt: string;
  format: string;
  partner: string;
  opp1: string;
  opp2: string;
  url: string;
  postedOn: string;
}

export type ChallengeField = keyof ChallengeFields;

export interface ChallengeContext {
  viewer: string;
  /** Belts in play and who holds each now. A belt with no entry is vacant. */
  belts: Record<string, string[] | undefined>;
  nowMs: number;
  /** Real Discourse: the post must be on the league's own board. */
  requiredOrigin?: string;
  /** Today in Eastern time (YYYY-MM-DD). */
  today: string;
  /** The Discourse post link may be left out (challenges are optional under the live rules). */
  urlOptional?: boolean;
}

export interface ParsedChallenge {
  format: Format;
  beltId?: string;
  side0: string[];
  side1: string[];
  /** Empty when the challenge has no Discourse post. */
  discourseUrl: string;
  postedAt: string;
}

export type ChallengeParse =
  | { ok: true; value: ParsedChallenge }
  | { ok: false; errors: Partial<Record<ChallengeField | "form", string>> };

const FORMATS: Format[] = ["singles", "tag", "dual"];

/** A belt dictates the format: tag belts need a tag match, every other belt singles. */
export const formatForBelt = (belt: string): Format => (belt.startsWith("tag") ? "tag" : "singles");

/**
 * Turns the challenge form into sides. For a held belt the challenged side is the holders, no
 * matter what the browser sent. Rules that need the database (rematch, ducking) run afterward.
 */
export function parseChallengeFields(f: ChallengeFields, ctx: ChallengeContext): ChallengeParse {
  const errors: Partial<Record<ChallengeField | "form", string>> = {};
  const belt = f.belt.trim();

  let format: Format;
  if (belt) {
    if (!(belt in ctx.belts)) errors.belt = "That belt is not in play";
    format = formatForBelt(belt);
  } else if (FORMATS.includes(f.format as Format)) {
    format = f.format as Format;
  } else {
    errors.format = "Pick a match type";
    format = "singles";
  }

  const pairs = format !== "singles";
  const partner = f.partner.trim();
  const side0 = pairs ? [ctx.viewer, partner] : [ctx.viewer];
  if (pairs && !partner) errors.partner = "Pick your partner";

  const holders = belt ? ctx.belts[belt] : undefined;
  const side1 = holders ? [...holders] : pairs ? [f.opp1.trim(), f.opp2.trim()] : [f.opp1.trim()];
  if (!holders) {
    if (!side1[0]) errors.opp1 = "Pick who you are challenging";
    else if (pairs && !side1[1]) errors.opp2 = "Pick the second opponent";
  }

  const all = [...side0, ...side1].filter(Boolean);
  if (new Set(all).size !== all.length && !errors.partner && !errors.opp1 && !errors.opp2) {
    errors.form = holders
      ? "You can't challenge for a belt you already hold"
      : "A player can only appear once";
  }

  let discourseUrl = "";
  if (ctx.urlOptional && !f.url.trim()) {
    // No post yet: the site hands the challenger text to paste on the board.
  } else try {
    const u = new URL(f.url.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    if (ctx.requiredOrigin && u.origin !== ctx.requiredOrigin) {
      errors.url = `The challenge has to be posted on ${ctx.requiredOrigin}`;
    }
    discourseUrl = u.toString();
  } catch {
    errors.url = "Paste the link to your challenge post on the Discourse board";
  }

  const postedOn = f.postedOn.trim();
  let postedAt = "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(postedOn) || new Date(`${postedOn}T00:00:00Z`).toISOString().slice(0, 10) !== postedOn) {
    errors.postedOn = "Pick the day you posted it";
  } else if (postedOn > ctx.today) {
    errors.postedOn = "That is in the future";
  } else {
    // Same convention as match dates: 16:00 UTC is the same Eastern day all year. Never later than now.
    postedAt = new Date(Math.min(Date.parse(`${postedOn}T16:00:00Z`), ctx.nowMs)).toISOString();
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { format, ...(belt ? { beltId: belt } : {}), side0, side1, discourseUrl, postedAt } };
}
