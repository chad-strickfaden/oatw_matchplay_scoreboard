import type { BeltId, RulesConfig } from "@/config/rules";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface Holder {
  username: string;
  displayName: string;
}

export interface CurrentReign {
  startedAt: string;
  defenses: number;
  /** When the latest successful defense was played. */
  lastDefenseAt?: string;
  holders: Holder[];
}

export interface BeltCard {
  beltId: BeltId;
  name: string;
  vacant: boolean;
  holders: Holder[];
  /** ISO start of the current reign. */
  heldSince: string | null;
  /** Whole days held, never negative. */
  daysHeld: number;
  defenses: number;
  /** World belt only: when the next defense is due. */
  defenseDueAt: string | null;
  /** Milliseconds until due; negative when overdue. */
  msUntilDue: number | null;
  overdue: boolean;
}

export function buildBeltCard(
  belt: { id: BeltId; name: string },
  reign: CurrentReign | null,
  now: Date,
  config: Pick<RulesConfig, "worldDefense">,
): BeltCard {
  if (!reign) {
    return {
      beltId: belt.id, name: belt.name, vacant: true, holders: [], heldSince: null,
      daysHeld: 0, defenses: 0, defenseDueAt: null, msUntilDue: null, overdue: false,
    };
  }
  const start = new Date(reign.startedAt).getTime();
  const daysHeld = Math.max(0, Math.floor((now.getTime() - start) / DAY_MS));
  // The next defense is due a window after the last one (or after the reign began).
  const windowStart = new Date(reign.lastDefenseAt ?? reign.startedAt).getTime();

  let defenseDueAt: string | null = null;
  let msUntilDue: number | null = null;
  if (belt.id === "world") {
    // Weather extensions are not tracked yet.
    const due = windowStart + config.worldDefense.windowDays * DAY_MS;
    defenseDueAt = new Date(due).toISOString();
    msUntilDue = due - now.getTime();
  }
  return {
    beltId: belt.id, name: belt.name, vacant: false, holders: reign.holders,
    heldSince: reign.startedAt, daysHeld, defenses: reign.defenses,
    defenseDueAt, msUntilDue, overdue: msUntilDue !== null && msUntilDue < 0,
  };
}

/** "12d 4h" / "3h 20m" / "OVERDUE 2d". */
export function formatCountdown(ms: number): string {
  const abs = Math.abs(ms);
  const d = Math.floor(abs / DAY_MS);
  const h = Math.floor((abs % DAY_MS) / 3_600_000);
  const m = Math.floor((abs % 3_600_000) / 60_000);
  const text = d > 0 ? `${d}d ${h}h` : `${h}h ${m}m`;
  return ms < 0 ? `OVERDUE ${text}` : text;
}
