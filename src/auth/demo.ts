import { createHash, timingSafeEqual } from "node:crypto";

const WINDOW_MS = 10 * 60_000;
const MAX_WRONG = 20;
let wrong: number[] = [];

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * Checks the demo site's passcode. After 20 wrong tries in 10 minutes (from anyone) every try
 * is refused until the window passes, which makes guessing impractical.
 */
export function checkDemoPasscode(expected: string, given: string, nowMs: number): "ok" | "wrong" | "locked" {
  wrong = wrong.filter((t) => nowMs - t < WINDOW_MS);
  if (wrong.length >= MAX_WRONG) return "locked";
  if (timingSafeEqual(digest(expected), digest(given.trim()))) return "ok";
  wrong.push(nowMs);
  return "wrong";
}

export function resetDemoPasscodeTries() {
  wrong = [];
}
