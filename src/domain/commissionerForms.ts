import type { MatchEdit } from "@/db/matches";
import { etDay } from "./reportForm";

export interface EditFields {
  result: string;
  margin: string;
  playedOn: string;
  course: string;
}

export type EditParse = { ok: true; changes: MatchEdit } | { ok: false; error: string };

const MARGIN = /^[0-9A-Za-z&/ .+-]{1,20}$/;

/**
 * Only what differs from the match as it stands becomes a change, so an untouched form is
 * "Nothing to change" instead of a pointless audit entry. A date is kept as is unless it moved.
 */
export function parseMatchEdit(
  f: EditFields,
  current: { result: string; margin: string | null; playedAt: string; course: string | null },
  nowMs: number,
): EditParse {
  const changes: MatchEdit = {};

  if (f.result && f.result !== current.result) {
    if (f.result !== "side0" && f.result !== "side1" && f.result !== "halved") return { ok: false, error: "Pick a valid result" };
    changes.result = f.result;
  }

  const margin = f.margin.trim();
  if (margin && !MARGIN.test(margin)) return { ok: false, error: "Use a margin like 2&1 or 1 up" };
  if (margin !== (current.margin ?? "")) changes.margin = margin || null;

  const course = f.course.trim();
  if (course.length > 80) return { ok: false, error: "Keep the course name under 80 characters" };
  if (course !== (current.course ?? "")) changes.course = course || null;

  const on = f.playedOn.trim();
  if (on && on !== etDay(current.playedAt)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(on) || new Date(`${on}T00:00:00Z`).toISOString().slice(0, 10) !== on) {
      return { ok: false, error: "That is not a real date" };
    }
    if (on > etDay(nowMs)) return { ok: false, error: "A match can't be from the future" };
    changes.playedAt = `${on}T16:00:00.000Z`;
  }
  return { ok: true, changes };
}

/** One readable line for the audit log. */
export function describeAudit(a: { action: string; targetType: string; targetId: string; detail: Record<string, unknown> | null }): string {
  const d = a.detail ?? {};
  const reason = typeof d.reason === "string" && d.reason ? ` Reason: ${d.reason}` : "";
  switch (a.action) {
    case "void_match": return `Voided match #${a.targetId}.${reason}`;
    case "rule_on_dispute":
      return `Ruled on the dispute over match #${a.targetId}: ${d.ruling === "void" ? "voided" : "result stands"}.${reason}`;
    case "force_confirm_match": return `Force-confirmed match #${a.targetId}.${reason}`;
    case "edit_match": {
      const after = (d.after ?? {}) as Record<string, unknown>;
      const before = (d.before ?? {}) as Record<string, unknown>;
      const parts = Object.keys(after).map((k) => `${k}: ${String(before[k] ?? "none")} → ${String(after[k] ?? "none")}`);
      return `Edited match #${a.targetId} (${parts.join(", ")}).${reason}`;
    }
    case "record_missed_defense": return `Recorded a missed ${String(d.belt)} defense (match #${a.targetId}).`;
    case "record_vacate": {
      const who = Array.isArray(d.players) ? d.players.map((p) => `@${String(p)}`).join(" and ") : "the holders";
      return `${who} vacated ${String(d.belt)}.`;
    }
    case "set_player_profile": {
      const after = (d.after ?? {}) as Record<string, unknown>;
      const before = (d.before ?? {}) as Record<string, unknown>;
      const parts = Object.keys(after).map((k) => `${k}: ${String(before[k] ?? "none")} → ${String(after[k] ?? "none")}`);
      return `Changed @${a.targetId} (${parts.join(", ")}).`;
    }
    case "player_approve": return `Approved @${a.targetId} to play.${typeof d.paidNote === "string" ? ` Fee: ${d.paidNote}` : ""}`;
    case "player_decline": return `Declined @${a.targetId}'s sign-up.`;
    case "player_deactivate": return `Set @${a.targetId} as inactive.`;
    case "player_reactivate": return `Set @${a.targetId} as active again.`;
    case "set_template": return d.after == null ? `Reset the "${a.targetId}" message template to the default.` : `Changed the "${a.targetId}" message template.`;
    default: return `${a.action} on ${a.targetType} ${a.targetId}.${reason}`;
  }
}
