"use server";

import { redirect } from "next/navigation";
import { requireViewer } from "@/auth/server";
import { getDb } from "@/db/client";
import { confirmMatch, reportMatch, RuleError } from "@/db/matches";
import { getChallengeToReport } from "@/db/reporting";
import { parseReportFields, type ReportField } from "@/domain/reportForm";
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
