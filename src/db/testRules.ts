import { afterEach, beforeEach } from "vitest";
import { draftRules, rules } from "@/config/rules";

/** Runs the surrounding tests under the pre-poll flow: a challenge is required and every player confirms. */
export function useConfirmFlow() {
  const live = { verification: rules.verification, requireChallenge: rules.requireChallenge };
  beforeEach(() => Object.assign(rules, { verification: draftRules.verification, requireChallenge: draftRules.requireChallenge }));
  afterEach(() => Object.assign(rules, live));
}
