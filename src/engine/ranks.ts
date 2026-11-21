import type { RankSnapshot } from "./types";

type Parsed = { ms: number; ranks: Record<string, number> };

function parse(snapshots: readonly RankSnapshot[]): Parsed[] {
  return snapshots
    .map((s) => ({ ms: Date.parse(s.takenAt), ranks: s.ranks }))
    .sort((a, b) => a.ms - b.ms);
}

export interface RankLookup {
  /** Rank in the latest snapshot at or before `atMs`. Undefined if unranked there. */
  rankAt(username: string, atMs: number): number | undefined;
  /** Best (lowest-numbered) rank in any snapshot within [fromMs, toMs]. */
  bestRankBetween(username: string, fromMs: number, toMs: number): number | undefined;
}

export function rankLookup(snapshots: readonly RankSnapshot[] = []): RankLookup {
  const snaps = parse(snapshots);
  return {
    rankAt(username, atMs) {
      let latest: Parsed | undefined;
      for (const s of snaps) {
        if (s.ms <= atMs) latest = s;
        else break;
      }
      return latest?.ranks[username];
    },
    bestRankBetween(username, fromMs, toMs) {
      let best: number | undefined;
      for (const s of snaps) {
        if (s.ms < fromMs) continue;
        if (s.ms > toMs) break;
        const r = s.ranks[username];
        if (r !== undefined && (best === undefined || r < best)) best = r;
      }
      return best;
    },
  };
}
