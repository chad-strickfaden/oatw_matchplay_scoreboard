import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { beforeEach, describe, expect, it } from "vitest";
import { TEMPLATES } from "@/domain/messages";
import { openDb, type Db } from "./client";
import { createChallenge, recordMissedDefense, reportMatch, RuleError, vacateBelt } from "./matches";
import { countChallengesWaitingOn, listChallenges } from "./reporting";
import { auditLog } from "./schema";
import { seedIfEmpty } from "./seedLib";
import { challengeMessage, getTemplate, listTemplates, matchMessage, setTemplate, vacateMessage } from "./templates";

const now = "2027-01-05T12:00:00Z";
const base = "https://belts.test";
let db: Db;
beforeEach(() => {
  db = openDb(":memory:");
  migrate(db, { migrationsFolder: "./drizzle" });
  seedIfEmpty(db);
});

describe("message templates", () => {
  it("uses the default until the Commissioner saves an edit, and Reset puts it back", () => {
    expect(getTemplate(db, "challenge")).toBe(TEMPLATES.challenge.default);
    setTemplate(db, { id: "challenge", body: "  {challengers} wants {opponents}\r\nnow  ", actor: "persistentlyoverpar", now });
    expect(getTemplate(db, "challenge")).toBe("{challengers} wants {opponents}\nnow");
    expect(listTemplates(db).find((t) => t.id === "challenge")?.edited).toBe(true);
    setTemplate(db, { id: "challenge", body: null, actor: "persistentlyoverpar", now });
    expect(getTemplate(db, "challenge")).toBe(TEMPLATES.challenge.default);
    expect(db.select().from(auditLog).all().filter((a) => a.action === "set_template")).toHaveLength(2);
  });

  it("refuses other people, empty text, unknown templates and misspelled placeholders", () => {
    const set = (id: string, body: string, actor = "persistentlyoverpar") => () => setTemplate(db, { id, body, actor, now });
    expect(set("challenge", "hi", "methridge")).toThrow(RuleError);
    expect(set("challenge", "   ")).toThrow(/empty/);
    expect(set("nope", "hi")).toThrow(/Unknown template/);
    expect(set("challenge", "{challenger} vs {opponents}")).toThrow(/\{challenger\}/);
  });

  it("writes the challenge text, with the saved wording", () => {
    const plain = createChallenge(db, { postedAt: now, format: "singles", side0: ["methridge"], side1: ["spicychimis"], createdBy: "methridge", now });
    const title = createChallenge(db, { postedAt: now, format: "singles", beltId: "world", side0: ["methridge"], side1: ["wreckhockey"], createdBy: "methridge", now });
    expect(challengeMessage(db, plain, base)).toContain("@spicychimis, you have been called out by @methridge. Singles match");
    expect(challengeMessage(db, plain, base)).toContain(`${base}/challenges`);
    expect(challengeMessage(db, title, base)).toContain("@methridge is coming for the **World** belt. @wreckhockey");
    setTemplate(db, { id: "challenge", body: "{challengers} > {opponents}", actor: "persistentlyoverpar", now });
    expect(challengeMessage(db, plain, base)).toBe("@methridge > @spicychimis");
    expect(challengeMessage(db, 999, base)).toBeNull();
  });

  it("a challenge with no Discourse post shows no link, and several can exist", () => {
    createChallenge(db, { postedAt: now, format: "singles", side0: ["methridge"], side1: ["spicychimis"], createdBy: "methridge", now });
    createChallenge(db, { postedAt: now, format: "singles", side0: ["cussingmussel"], side1: ["spicychimis"], createdBy: "cussingmussel", now });
    expect(listChallenges(db).map((c) => c.discourseUrl)).toEqual([null, null]);
    expect(countChallengesWaitingOn(db, "spicychimis")).toBe(2);
    expect(countChallengesWaitingOn(db, "methridge")).toBe(0);
  });

  it("writes the result, missed defense and vacated belt text", () => {
    const plain = reportMatch(db, { format: "singles", side0: ["methridge"], side1: ["spicychimis"], result: "side0", margin: "2&1", course: "Turnberry", playedAt: now, reportedBy: "methridge", now });
    expect(matchMessage(db, plain, base)).toContain("**RESULT:** @methridge beat @spicychimis 2&1 at Turnberry.");
    const title = reportMatch(db, { format: "singles", beltId: "world", scorecardPath: "x.png", side0: ["methridge"], side1: ["wreckhockey"], result: "side0", playedAt: now, reportedBy: "methridge", now });
    expect(matchMessage(db, title, base)).toContain("Your World champion: @methridge");
    const missed = recordMissedDefense(db, { belt: "world", contender: "spicychimis", playedAt: now, actor: "persistentlyoverpar", now });
    expect(matchMessage(db, missed, base)).toContain("@methridge did not defend the **World** belt by Jan 5, 2027 and has been stripped. @spicychimis is your new World champion.");
    const vacated = vacateBelt(db, { belt: "world", reason: "moved to Florida", actor: "persistentlyoverpar", now: "2027-01-06T12:00:00Z" });
    expect(vacateMessage(db, vacated, base)).toContain("**The World belt is vacant.** @spicychimis gave it up (moved to Florida).");
  });
});
