import { count, eq } from "drizzle-orm";
import { REGIONS } from "@/config/regions";
import { COMMISSIONER } from "@/config/people";
import { demoCourses, demoMatchesPerSeason, demoMonthWeights, demoPlayers } from "@/config/demoData";
import type { Db } from "./client";
import { getStandings } from "./engineData";
import {
  createChallenge, disputeMatch, recordMissedDefense, reportMatch, respondToChallenge, RuleError, ruleOnDispute,
  type MatchResult, type NewMatch,
} from "./matches";
import { matchPlayers, matches, players } from "./schema";

const DAY = 24 * 60 * 60 * 1000;

/** Small deterministic generator, so the demo looks the same every time. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface DemoOptions {
  /** First day of the first season (UTC ISO). */
  start: string;
  /** Last day with matches (UTC ISO), normally today. */
  end: string;
  /** A stored scorecard file name to attach to title matches. */
  scorecardPath: string;
  seed?: number;
}

/**
 * Fills an empty database with invented matches from `start` to `end`: ordinary singles and tag
 * matches paced by the month weights, a World defense about every 30 days against the points
 * leader, tag title matches in season, one missed defense, a few disputes and open challenges.
 */
export function seedDemo(db: Db, o: DemoOptions): string {
  if ((db.select({ n: count() }).from(matches).get()?.n ?? 0) > 0) {
    throw new Error("This database already has matches. The demo data only goes into an empty one.");
  }
  const rand = mulberry32(o.seed ?? 2026);
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
  const regions = Object.keys(REGIONS);

  for (const [i, username] of demoPlayers.entries()) {
    db.insert(players).values({ username, displayName: username }).onConflictDoNothing().run();
    db.update(players).set({ region: regions[i % regions.length]! }).where(eq(players.username, username)).run();
  }

  // Skill decides who tends to win; activity decides who plays a lot.
  const skill = new Map(demoPlayers.map((u) => [u, (rand() + rand() + rand() - 1.5) * 1.6]));
  const activity = new Map(demoPlayers.map((u) => [u, 0.5 + rand() * 1.5]));
  const totalActivity = [...activity.values()].reduce((a, b) => a + b, 0);
  const pickPlayer = (not: readonly string[]): string => {
    for (;;) {
      let r = rand() * totalActivity;
      for (const [u, w] of activity) {
        r -= w;
        if (r <= 0) { if (!not.includes(u)) return u; break; }
      }
    }
  };
  const strength = (side: readonly string[]) => side.reduce((s, u) => s + (skill.get(u) ?? 0), 0) / side.length;
  const outcome = (a: readonly string[], b: readonly string[], allowHalved: boolean): MatchResult => {
    if (allowHalved && rand() < 0.08) return "halved";
    return rand() < 1 / (1 + Math.exp(-(strength(a) - strength(b)))) ? "side0" : "side1";
  };
  const margin = (r: MatchResult) =>
    r === "halved" ? undefined : pick(["1 up", "1 up", "2 up", "2&1", "2&1", "3&2", "3&2", "4&3", "5&4", "19 holes"]);

  const pairTimes = new Map<string, number[]>();
  const recentPair = (a: string, b: string, t: number) =>
    (pairTimes.get([a, b].sort().join("|")) ?? []).filter((x) => t - x < 90 * DAY).length;
  const notePair = (s0: readonly string[], s1: readonly string[], t: number) => {
    for (const a of s0) for (const b of s1) {
      const k = [a, b].sort().join("|");
      pairTimes.set(k, [...(pairTimes.get(k) ?? []), t]);
    }
  };

  let n = 0;
  const post = (t: number, m: Omit<NewMatch, "playedAt" | "now" | "reportedBy" | "course" | "margin">): number => {
    const id = reportMatch(db, {
      ...m, margin: margin(m.result), course: pick(demoCourses),
      playedAt: new Date(t).toISOString(), now: new Date(t + 3 * 60 * 60 * 1000).toISOString(),
      reportedBy: pick([...m.side0, ...m.side1]),
    });
    notePair(m.side0, m.side1, t);
    n += 1;
    return id;
  };
  const holdersAt = (t: number) => getStandings(db, { asOf: new Date(t).toISOString() });

  const startMs = Date.parse(o.start);
  const endMs = Date.parse(o.end);
  const weightSum = demoMonthWeights.reduce((a, b) => a + b, 0);
  let worldDue = startMs + 25 * DAY;
  let tagDue = startMs + 120 * DAY;
  let missedDone = false;
  let titles = 0;

  for (let d = startMs; d <= endMs; d += DAY) {
    const date = new Date(d);
    const t = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 16);
    const month = date.getUTCMonth();
    const winter = month === 11 || month <= 1;
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;

    // World title: the points leader gets the shot. Winter defenses run late on weather extensions.
    if (t >= worldDue) {
      const s = holdersAt(t);
      const champ = s.holders.world;
      const ranked = s.players.filter((p) => p.rank !== null && !champ?.includes(p.username)).map((p) => p.username);
      const order = ranked.length ? ranked : [pickPlayer(champ ?? [])];
      if (champ && !missedDone && winter && d - startMs > 400 * DAY) {
        recordMissedDefense(db, { belt: "world", contender: order[0]!, playedAt: new Date(t).toISOString(), actor: COMMISSIONER, now: new Date(t).toISOString() });
        missedDone = true;
        n += 1;
      } else {
        // Usually the points leader; sometimes the next man up, as when the leader can't make the date.
        const first = rand() < 0.65 ? 0 : rand() < 0.6 ? 1 : 2;
        const shots = [...order.slice(first, 8), ...order.slice(0, first)];
        for (const contender of shots) {
          const side1 = champ ?? [pickPlayer([contender])];
          try {
            // The champ gets a small edge: he got there for a reason.
            const result: MatchResult = rand() < 1 / (1 + Math.exp(-(strength([contender]) - strength(side1) - 0.5))) ? "side0" : "side1";
            post(t, { format: "singles", beltId: "world", scorecardPath: o.scorecardPath, side0: [contender], side1, result });
            titles += 1;
            break;
          } catch (e) {
            if (!(e instanceof RuleError)) throw e; // rematch rule: the next contender gets the shot
          }
        }
      }
      worldDue = t + (winter ? 30 + Math.floor(rand() * 20) : 16 + Math.floor(rand() * 14)) * DAY;
    }

    // Tag title, in season only. The challengers pick the format.
    if (t >= tagDue && month >= 3 && month <= 9) {
      const champs = holdersAt(t).holders.tag;
      const a = pickPlayer(champs ?? []);
      const side0 = [a, pickPlayer([a, ...(champs ?? [])])];
      const side1 = champs ?? (() => { const c = pickPlayer(side0); return [c, pickPlayer([c, ...side0])]; })();
      try {
        post(t, { format: "tag", beltId: "tag", tagFormat: rand() < 0.6 ? "best_ball" : "alt_shot", scorecardPath: o.scorecardPath, side0, side1, result: outcome(side0, side1, false) });
        titles += 1;
      } catch (e) {
        if (!(e instanceof RuleError)) throw e;
      }
      tagDue = t + (35 + Math.floor(rand() * 30)) * DAY;
    }

    // Ordinary matches.
    const expected = (demoMatchesPerSeason / 365) * (demoMonthWeights[month]! / (weightSum / 12)) * (weekend ? 2 : 0.6);
    let todays = Math.floor(expected) + (rand() < expected % 1 ? 1 : 0);
    while (todays-- > 0) {
      const a = pickPlayer([]);
      if (rand() < 0.12) {
        const b = pickPlayer([a]);
        const c = pickPlayer([a, b]);
        const side0 = [a, b];
        const side1 = [c, pickPlayer([a, b, c])];
        post(t, { format: "tag", tagFormat: rand() < 0.6 ? "best_ball" : "alt_shot", side0, side1, result: outcome(side0, side1, true) });
        continue;
      }
      let b = pickPlayer([a]);
      // Mostly respect the repeat-opponent limit; now and then someone plays a third that scores zero.
      for (let tries = 0; tries < 5 && recentPair(a, b, t) >= 2 && rand() > 0.03; tries++) b = pickPlayer([a]);
      post(t, { format: "singles", side0: [a], side1: [b], result: outcome([a], [b], true) });
    }
  }

  // A few disputes among the newest results: one open, one ruled to stand, one voided.
  const recent = db.select().from(matches).all()
    .filter((m) => m.beltId === null && m.format === "singles" && m.result !== "halved")
    .sort((x, y) => y.id - x.id);
  const now = new Date(endMs).toISOString();
  const disputeOne = (m: (typeof recent)[number] | undefined, reason: string, ruling?: "stands" | "void", why = "") => {
    if (!m) return;
    const other = db.select().from(matchPlayers).where(eq(matchPlayers.matchId, m.id)).all()
      .map((r) => r.username).find((u) => u !== m.reportedBy);
    if (!other) return;
    const at = (days: number) => new Date(Math.min(endMs, Date.parse(m.reportedAt) + days * DAY)).toISOString();
    disputeMatch(db, { matchId: m.id, by: other, reason, now: at(1) });
    if (ruling) ruleOnDispute(db, { matchId: m.id, actor: COMMISSIONER, ruling, reason: why, now: at(2) });
  };
  // The open dispute has to read true: the loser says the reporter, who is down as the winner, has it backwards.
  const reporterWon = (m: (typeof recent)[number]) =>
    db.select().from(matchPlayers).where(eq(matchPlayers.matchId, m.id)).all()
      .some((r) => r.username === m.reportedBy && r.side === (m.result === "side0" ? 0 : 1));
  const backwards = recent.find(reporterWon);
  disputeOne(backwards, "He has the winner backwards. I closed him out on 17.");
  recent.splice(0, recent.length, ...recent.filter((m) => m !== backwards));
  disputeOne(recent[0], "We agreed it was a practice round.", "stands", "Both players called it a ranked match on the first tee.");
  disputeOne(recent[1], "This match was never played.", "void", "Reporter confirmed he entered the wrong opponent.");

  // Some posted challenges, to show the optional challenge board.
  const s = holdersAt(endMs);
  const ranked = s.players.filter((p) => p.rank !== null).map((p) => p.username);
  const champ = s.holders.world?.[0];
  const url = (i: number) => `https://refuge.nolayingup.com/t/oatw-demo-challenge/${i}`;
  const posted = new Date(endMs - 2 * DAY).toISOString();
  const tryChallenge = (i: number, side0: string, side1: string, belt: boolean, accept: boolean) => {
    try {
      const id = createChallenge(db, {
        discourseUrl: url(i), postedAt: posted, format: "singles", ...(belt ? { beltId: "world" as const } : {}),
        side0: [side0], side1: [side1], createdBy: side0, now,
      });
      if (accept) respondToChallenge(db, { challengeId: id, by: side1, response: "accepted", now });
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
    }
  };
  const nonChamp = ranked.filter((u) => u !== champ);
  if (champ && nonChamp[0]) tryChallenge(1, nonChamp[0], champ, true, true);
  if (nonChamp[5] && nonChamp[2]) tryChallenge(2, nonChamp[5], nonChamp[2], false, false);
  if (nonChamp[12] && nonChamp[7]) tryChallenge(3, nonChamp[12], nonChamp[7], false, true);
  if (nonChamp[20] && nonChamp[3]) tryChallenge(4, nonChamp[20], nonChamp[3], false, false);

  return `demo data: ${demoPlayers.length} players, ${n} matches (${titles} title matches) from ${o.start.slice(0, 10)} to ${o.end.slice(0, 10)}`;
}
