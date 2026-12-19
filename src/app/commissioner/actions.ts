"use server";

import { decideSignup, type SignupDecision } from "@/db/signups";
import { redirect } from "next/navigation";
import { requireCommissionerViewer } from "@/auth/server";
import type { BeltId } from "@/config/rules";
import { isRegion } from "@/config/regions";
import { getDb } from "@/db/client";
import {
  editMatch, forceConfirmMatch, recordMissedDefense, RuleError, ruleOnDispute, setPlayerProfile, vacateBelt, voidMatch,
} from "@/db/matches";
import { matches } from "@/db/schema";
import { setTemplate } from "@/db/templates";
import { parseMatchEdit } from "@/domain/commissionerForms";
import { etDay } from "@/domain/reportForm";
import { eq } from "drizzle-orm";

const text = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

/** Runs one Commissioner action as the Commissioner and returns to the panel with the outcome. */
async function act(okKey: string, run: (actor: string) => number | void, back = "/commissioner"): Promise<never> {
  const { actor } = await requireCommissionerViewer();
  let id: number | void;
  try {
    id = run(actor);
  } catch (e) {
    if (e instanceof RuleError) redirect(`${back}?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  // The id lets the panel show the Discourse text for what was just recorded.
  redirect(`${back}?ok=${okKey}${typeof id === "number" ? `&id=${id}` : ""}`);
}

const matchId = (f: FormData) => Number(text(f, "matchId"));

export async function voidAction(f: FormData): Promise<void> {
  await act("voided", (actor) => voidMatch(getDb(), { matchId: matchId(f), actor, reason: text(f, "reason"), now: new Date() }));
}

export async function rulingAction(f: FormData): Promise<void> {
  await act("ruled", (actor) => ruleOnDispute(getDb(), {
    matchId: matchId(f), actor, ruling: text(f, "ruling") === "void" ? "void" : "stands", reason: text(f, "reason"), now: new Date(),
  }));
}

export async function forceConfirmAction(f: FormData): Promise<void> {
  await act("confirmed", (actor) => forceConfirmMatch(getDb(), { matchId: matchId(f), actor, reason: text(f, "reason"), now: new Date() }));
}

export async function editAction(f: FormData): Promise<void> {
  await act("edited", (actor) => {
    const db = getDb();
    const current = db.select().from(matches).where(eq(matches.id, matchId(f))).get();
    if (!current) throw new RuleError("No such match");
    const parsed = parseMatchEdit(
      { result: text(f, "result"), margin: text(f, "margin"), playedOn: text(f, "playedOn"), course: text(f, "course") },
      current, Date.now(),
    );
    if (!parsed.ok) throw new RuleError(parsed.error);
    editMatch(db, { matchId: current.id, actor, reason: text(f, "reason"), changes: parsed.changes, now: new Date() });
  });
}

export async function playerAction(f: FormData): Promise<void> {
  await act("player", (actor) => {
    const region = text(f, "region");
    if (region && !isRegion(region)) throw new RuleError("Unknown region");
    setPlayerProfile(getDb(), {
      username: text(f, "username"), displayName: text(f, "displayName"), region: region || null, actor, now: new Date(),
    });
  });
}

const decide = async (f: FormData, decision: SignupDecision) =>
  act(`signup_${decision}`, (actor) =>
    decideSignup(getDb(), { username: text(f, "username"), decision, paidNote: text(f, "paidNote"), actor, now: new Date() }));

export async function signupAction(f: FormData): Promise<void> {
  await decide(f, text(f, "decision") as SignupDecision);
}
// A button with its own formAction can't carry a name, so these two get an action each.
export async function deactivateAction(f: FormData): Promise<void> { await decide(f, "deactivate"); }
export async function reactivateAction(f: FormData): Promise<void> { await decide(f, "reactivate"); }

export async function vacateAction(f: FormData): Promise<void> {
  await act("vacated", (actor) =>
    vacateBelt(getDb(), { belt: text(f, "belt") as BeltId, reason: text(f, "reason").trim() || undefined, actor, now: new Date() }));
}

export async function missedDefenseAction(f: FormData): Promise<void> {
  await act("missed", (actor) => {
    const on = text(f, "playedOn");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(on) || on > etDay(Date.now())) throw new RuleError("Pick the day the defense was due (not in the future)");
    return recordMissedDefense(getDb(), { belt: "world", contender: text(f, "contender"), playedAt: `${on}T16:00:00.000Z`, actor, now: new Date() });
  });
}

export async function templateAction(f: FormData): Promise<void> {
  const reset = text(f, "reset") === "1";
  await act(reset ? "reset" : "saved", (actor) => {
    setTemplate(getDb(), { id: text(f, "id"), body: reset ? null : text(f, "body"), actor, now: new Date() });
  }, "/commissioner/templates");
}
