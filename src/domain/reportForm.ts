import type { MatchResult } from "@/db/matches";

/** Raw text fields from the Report a result form. */
export interface ReportFields {
  playedOn: string;
  result: string;
  margin: string;
  course: string;
  forfeit: string;
}

/** What the form needs to know about the match: its belt, and when its challenge was posted (null with no challenge). */
export interface ChallengeFacts {
  beltId: string | null;
  postedAt: string | null;
}

export type ReportField = keyof ReportFields | "scorecard";

export interface ParsedReport {
  playedAt: string;
  result: MatchResult;
  margin?: string;
  course?: string;
  forfeit?: "forfeit";
}

export type ReportParse =
  | { ok: true; value: ParsedReport }
  | { ok: false; errors: Partial<Record<ReportField, string>> };

const etDayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The calendar day in America/New_York, as YYYY-MM-DD. */
export function etDay(at: string | number | Date): string {
  return etDayFormat.format(new Date(at));
}

/** A title match needs a scorecard photo unless it ended by forfeit. */
export function needsScorecard(beltId: string | null, forfeit: boolean): boolean {
  return beltId !== null && !forfeit;
}

const MARGIN = /^[0-9A-Za-z&/ .+-]{1,20}$/;

/**
 * Checks the form against the challenge. Dates are calendar days in Eastern time; a match is
 * stored at 16:00 UTC that day, which is the same Eastern day all year (noon or 11am).
 */
export function parseReportFields(
  f: ReportFields,
  challenge: ChallengeFacts,
  nowMs: number,
  hasScorecard: boolean,
): ReportParse {
  const errors: Partial<Record<ReportField, string>> = {};

  const playedOn = f.playedOn.trim();
  let playedAt = "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(playedOn) || Number.isNaN(Date.parse(`${playedOn}T00:00:00Z`))) {
    errors.playedOn = "Pick the day you played";
  } else if (new Date(`${playedOn}T00:00:00Z`).toISOString().slice(0, 10) !== playedOn) {
    errors.playedOn = "That is not a real date";
  } else if (playedOn > etDay(nowMs)) {
    errors.playedOn = "You can't report a match from the future";
  } else if (challenge.postedAt !== null && playedOn < etDay(challenge.postedAt)) {
    errors.playedOn = "That is before the challenge was posted";
  } else {
    playedAt = `${playedOn}T16:00:00.000Z`;
  }

  const result = f.result as MatchResult;
  if (result !== "side0" && result !== "side1" && result !== "halved") {
    errors.result = "Say who won, or that it was halved";
  }

  const forfeit = f.forfeit === "forfeit";
  if (forfeit && result === "halved") errors.result = "A forfeit has a winner";

  const margin = f.margin.trim();
  if (margin && !MARGIN.test(margin)) errors.margin = "Use something like 2&1 or 1 up";

  const course = f.course.trim();
  if (course.length > 80) errors.course = "Keep the course name under 80 characters";

  if (needsScorecard(challenge.beltId, forfeit) && !hasScorecard) {
    errors.scorecard = "A title match needs a photo of the scorecard";
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      playedAt,
      result,
      ...(margin ? { margin } : {}),
      ...(course ? { course } : {}),
      ...(forfeit ? { forfeit: "forfeit" as const } : {}),
    },
  };
}

/** "Alpha & Bravo" */
export const sideLabel = (side: { displayName: string }[]) => side.map((p) => p.displayName).join(" & ");

/** A one-line summary of a reported result, for the confirmation card. */
export function resultLine(
  a: string,
  b: string,
  result: string,
  margin: string | null,
  forfeit: string | null,
): string {
  const tail = [margin, forfeit === "forfeit" ? "by forfeit" : null].filter(Boolean).join(" ");
  if (result === "halved") return `${a} and ${b} halved the match`;
  const [winner, loser] = result === "side0" ? [a, b] : [b, a];
  return `${winner} beat ${loser}${tail ? ` ${tail}` : ""}`;
}
