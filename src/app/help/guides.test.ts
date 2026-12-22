import { beforeEach, describe, expect, it, vi } from "vitest";

const config = vi.hoisted(() => ({
  requireChallenge: false,
  verification: { mode: "post_then_dispute", disputeDays: 7 },
}));
vi.mock("@/config/rules", () => ({ rules: config }));

import { getGuides } from "./guides";

beforeEach(() => {
  config.requireChallenge = false;
  config.verification.mode = "post_then_dispute";
  config.verification.disputeDays = 7;
});

const text = (slug: string) => getGuides().find((g) => g.slug === slug)!.steps.join(" ");

describe("user help guides", () => {
  it("provides unique, linkable guides with steps and recovery advice", () => {
    const guides = getGuides();
    expect(new Set(guides.map((g) => g.slug)).size).toBe(guides.length);
    expect(guides.length).toBe(7);
    for (const guide of guides) {
      expect(guide.slug).toMatch(/^[a-z-]+$/);
      expect(guide.href).toMatch(/^\//);
      expect(guide.steps.length).toBeGreaterThan(2);
      expect(guide.troubleshooting.length).toBeGreaterThan(0);
    }
  });

  it("describes immediate posting and the configured dispute window", () => {
    config.verification.disputeDays = 3;
    expect(text("report")).toContain("3 days");
    expect(text("review-results")).toContain("do not need to confirm");
    expect(text("review-results")).toContain("3 days");
  });

  it("switches to confirmation instructions when required", () => {
    config.verification.mode = "all_confirm";
    expect(text("report")).toContain("waits for everyone");
    expect(text("review-results")).toContain("Yes, that's right");
    expect(text("review-results")).not.toContain("already counts");
  });

  it("only offers reporting without a challenge when allowed", () => {
    expect(text("report")).toContain("without an accepted challenge");
    config.requireChallenge = true;
    expect(text("report")).not.toContain("without an accepted challenge");
    expect(text("challenge")).toContain("@tag the opponent first");
    expect(text("challenge")).not.toContain("is optional");
  });
});
