"use server";

import { redirect } from "next/navigation";
import { authConfig, requireViewer } from "@/auth/server";
import { getDb } from "@/db/client";
import { createChallenge, respondToChallenge, RuleError, withdrawChallenge } from "@/db/matches";
import { getBeltHolders } from "@/db/queries";
import { parseChallengeFields, type ChallengeField } from "@/domain/challengeForm";
import { etDay } from "@/domain/reportForm";
import { rules, type BeltId } from "@/config/rules";

export interface ChallengeState {
  errors: Partial<Record<ChallengeField | "form", string>>;
  values: Record<ChallengeField, string>;
}

const text = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

export async function submitChallenge(_prev: ChallengeState, form: FormData): Promise<ChallengeState> {
  const values = {
    belt: text(form, "belt"), format: text(form, "format"), partner: text(form, "partner"),
    opp1: text(form, "opp1"), opp2: text(form, "opp2"), url: text(form, "url"), postedOn: text(form, "postedOn"),
  };
  const fail = (errors: ChallengeState["errors"]): ChallengeState => ({ errors, values });

  const viewer = await requireViewer();
  if (!viewer.username) return fail({ form: "Sign-in is switched off on this server, so challenges can't be posted." });

  const db = getDb();
  const config = authConfig();
  const now = new Date();
  const parsed = parseChallengeFields(values, {
    viewer: viewer.username,
    belts: getBeltHolders(db, now),
    nowMs: now.getTime(),
    today: etDay(now),
    urlOptional: !rules.requireChallenge,
    requiredOrigin: config.mode === "discourse" ? new URL(config.discourseUrl).origin : undefined,
  });
  if (!parsed.ok) return fail(parsed.errors);
  const tagFormat = text(form, "tagFormat");
  if (parsed.value.beltId && parsed.value.format === "tag" && !tagFormat) {
    return fail({ form: "Pick best ball or alternate shot. The challengers choose the format for a Tag Team title match." });
  }

  let id: number;
  try {
    id = createChallenge(db, {
      discourseUrl: parsed.value.discourseUrl || undefined,
      postedAt: parsed.value.postedAt,
      format: parsed.value.format,
      beltId: parsed.value.beltId as BeltId | undefined,
      tagFormat: parsed.value.format === "tag" && (tagFormat === "best_ball" || tagFormat === "alt_shot") ? tagFormat : undefined,
      side0: parsed.value.side0,
      side1: parsed.value.side1,
      createdBy: viewer.username,
      now,
    });
  } catch (e) {
    if (e instanceof RuleError) return fail({ form: e.message });
    console.error("challenge failed", e);
    return fail({ form: "Something went wrong saving that challenge. Nothing was recorded." });
  }
  redirect(`/challenges?posted=${id}`);
}

/** Runs a challenge action as the signed-in player and sends them back with the outcome. */
async function act(run: (username: string) => void, okParam: string): Promise<never> {
  const viewer = await requireViewer();
  if (!viewer.username) redirect("/challenges");
  try {
    run(viewer.username);
  } catch (e) {
    if (e instanceof RuleError) redirect(`/challenges?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`/challenges?${okParam}=1`);
}

export async function respond(form: FormData): Promise<void> {
  const response = text(form, "response") === "accepted" ? "accepted" : "declined";
  await act(
    (by) => respondToChallenge(getDb(), { challengeId: Number(text(form, "challengeId")), by, response, now: new Date() }),
    response,
  );
}

export async function withdraw(form: FormData): Promise<void> {
  await act(
    (by) => withdrawChallenge(getDb(), { challengeId: Number(text(form, "challengeId")), by, now: new Date() }),
    "withdrawn",
  );
}
