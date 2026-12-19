"use server";

import { redirect } from "next/navigation";
import { requireViewer } from "@/auth/server";
import { getDb } from "@/db/client";
import { confirmMatch, disputeMatch, reportMatch, RuleError, type TagFormat } from "@/db/matches";
import { getBeltHolders } from "@/db/queries";
import { parseQuickReport, type QuickField, type QuickFields } from "@/domain/quickReport";
import { getChallengeToReport } from "@/db/reporting";
import { etDay, parseReportFields, type ReportField } from "@/domain/reportForm";
import type { Format } from "@/engine/types";
import type { BeltId } from "@/config/rules";
import { deleteScorecard, saveScorecard, UploadError } from "@/storage/scorecards";

export interface ReportState {
  errors: Partial<Record<ReportField | "form", string>>;
  /** What was typed, so a failed submit does not wipe the form. */
  values: { playedOn: string; result: string; margin: string; course: string; forfeit: string };
}

const text = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

export async function submitReport(_prev: ReportState, form: FormData): Promise<ReportState> {
  const values = {
    playedOn: text(form, "playedOn"),
    result: text(form, "result"),
    margin: text(form, "margin"),
    course: text(form, "course"),
    forfeit: text(form, "forfeit"),
  };
  const fail = (errors: ReportState["errors"]): ReportState => ({ errors, values });

  const viewer = await requireViewer();
  if (!viewer.username) return fail({ form: "Sign-in is switched off on this server, so results can't be reported." });

  const db = getDb();
  const challenge = getChallengeToReport(db, Number(text(form, "challengeId")));
  if (!challenge) return fail({ form: "That challenge is no longer waiting for a result." });
  const side0 = challenge.side0.map((p) => p.username);
  const side1 = challenge.side1.map((p) => p.username);
  if (!viewer.isCommissioner && ![...side0, ...side1].includes(viewer.username)) {
    return fail({ form: "Only a player in the match can report it." });
  }

  const file = form.get("scorecard");
  const upload = file instanceof File && file.size > 0 ? file : null;
  const parsed = parseReportFields(values, challenge, Date.now(), upload !== null);
  if (!parsed.ok) return fail(parsed.errors);

  let stored: string | undefined;
  let matchId: number;
  try {
    if (upload) stored = saveScorecard(new Uint8Array(await upload.arrayBuffer()));
    matchId = reportMatch(db, {
      challengeId: challenge.id,
      format: challenge.format as Format,
      beltId: (challenge.beltId ?? undefined) as BeltId | undefined,
      tagFormat: (challenge.tagFormat ?? undefined) as TagFormat | undefined,
      playedAt: parsed.value.playedAt,
      result: parsed.value.result,
      margin: parsed.value.margin,
      course: parsed.value.course,
      forfeit: parsed.value.forfeit,
      scorecardPath: stored,
      side0,
      side1,
      reportedBy: viewer.username,
      now: new Date(),
    });
  } catch (e) {
    if (stored) deleteScorecard(stored);
    if (e instanceof UploadError) return fail({ scorecard: e.message });
    if (e instanceof RuleError) return fail({ form: e.message });
    console.error("report failed", e);
    return fail({ form: "Something went wrong saving that result. Nothing was recorded." });
  }
  redirect(`/report?done=${matchId}`);
}

export async function confirmResult(form: FormData): Promise<void> {
  const viewer = await requireViewer();
  if (!viewer.username) return;
  let ok = true;
  try {
    confirmMatch(getDb(), { matchId: Number(text(form, "matchId")), by: viewer.username, now: new Date() });
  } catch (e) {
    // Not your match, already confirmed in another tab, or voided: the page shows the real state.
    if (!(e instanceof RuleError)) throw e;
    ok = false;
  }
  redirect(ok ? "/report?confirmed=1" : "/report");
}

export interface QuickState {
  errors: Partial<Record<QuickField, string>>;
  /** What was typed, so a failed submit does not wipe the form. */
  values: QuickFields;
}

/** The quick report: opponent and who won. No challenge needed; the result posts at once. */
export async function submitQuickReport(_prev: QuickState, form: FormData): Promise<QuickState> {
  const values: QuickFields = {
    format: text(form, "format"), partner: text(form, "partner"), opp1: text(form, "opp1"), opp2: text(form, "opp2"),
    outcome: text(form, "outcome"), belt: text(form, "belt"), tagFormat: text(form, "tagFormat"),
    playedOn: text(form, "playedOn"), margin: text(form, "margin"), course: text(form, "course"), forfeit: text(form, "forfeit"),
  };
  const fail = (errors: QuickState["errors"]): QuickState => ({ errors, values });

  const viewer = await requireViewer();
  if (!viewer.username) return fail({ form: "Sign-in is switched off on this server, so results can't be reported." });

  const db = getDb();
  const now = new Date();
  const file = form.get("scorecard");
  const upload = file instanceof File && file.size > 0 ? file : null;
  const parsed = parseQuickReport(values, {
    viewer: viewer.username, belts: getBeltHolders(db, now), nowMs: now.getTime(), today: etDay(now), hasScorecard: upload !== null,
  });
  if (!parsed.ok) return fail(parsed.errors);

  let stored: string | undefined;
  let matchId: number;
  try {
    if (upload) stored = saveScorecard(new Uint8Array(await upload.arrayBuffer()));
    matchId = reportMatch(db, {
      ...parsed.value, beltId: parsed.value.beltId as BeltId | undefined,
      scorecardPath: stored, reportedBy: viewer.username, now,
    });
  } catch (e) {
    if (stored) deleteScorecard(stored);
    if (e instanceof UploadError) return fail({ scorecard: e.message });
    if (e instanceof RuleError) return fail({ form: e.message });
    console.error("quick report failed", e);
    return fail({ form: "Something went wrong saving that result. Nothing was recorded." });
  }
  redirect(`/report?done=${matchId}`);
}

export async function disputeResult(form: FormData): Promise<void> {
  const viewer = await requireViewer();
  if (!viewer.username) return;
  try {
    disputeMatch(getDb(), { matchId: Number(text(form, "matchId")), by: viewer.username, reason: text(form, "reason"), now: new Date() });
  } catch (e) {
    if (!(e instanceof RuleError)) throw e;
    redirect(`/report?error=${encodeURIComponent(e.message)}`);
  }
  redirect("/report?disputed=1");
}
