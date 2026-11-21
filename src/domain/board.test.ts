import { describe, expect, it } from "vitest";
import { buildBeltCard, formatCountdown } from "./board";

const config = { worldDefense: { windowDays: 30, extensionChunkDays: 7, extensionCapDays: 21 } };
const world = { id: "world" as const, name: "World" };
const holder = { username: "wreckhockey", displayName: "wreckhockey" };
const reign = { startedAt: "2026-12-01T00:00:00Z", defenses: 2, holders: [holder] };

describe("buildBeltCard", () => {
  it("shows a vacant belt", () => {
    const c = buildBeltCard(world, null, new Date("2026-12-05T00:00:00Z"), config);
    expect(c).toMatchObject({ vacant: true, holders: [], defenseDueAt: null, overdue: false });
  });

  it("counts whole days held", () => {
    const c = buildBeltCard(world, reign, new Date("2026-12-11T23:59:00Z"), config);
    expect(c.daysHeld).toBe(10);
    expect(c.defenses).toBe(2);
  });

  it("never reports negative days before a reign starts", () => {
    const c = buildBeltCard(world, reign, new Date("2026-11-21T00:00:00Z"), config);
    expect(c.daysHeld).toBe(0);
  });

  it("sets the World defense deadline from the config window", () => {
    const c = buildBeltCard(world, reign, new Date("2026-12-11T00:00:00Z"), config);
    expect(c.defenseDueAt).toBe("2026-12-31T00:00:00.000Z");
    expect(c.msUntilDue).toBe(20 * 86_400_000);
    const short = { worldDefense: { ...config.worldDefense, windowDays: 21 } };
    expect(buildBeltCard(world, reign, new Date("2026-12-11T00:00:00Z"), short).defenseDueAt)
      .toBe("2026-12-22T00:00:00.000Z");
  });

  it("flags an overdue World defense", () => {
    const c = buildBeltCard(world, reign, new Date("2027-01-02T00:00:00Z"), config);
    expect(c.overdue).toBe(true);
  });

  it("has no deadline on non-World belts", () => {
    const c = buildBeltCard({ id: "open", name: "Open" }, reign, new Date("2026-12-11T00:00:00Z"), config);
    expect(c.defenseDueAt).toBeNull();
    expect(c.overdue).toBe(false);
  });
});

describe("formatCountdown", () => {
  it("formats days, hours and minutes", () => {
    expect(formatCountdown(12 * 86_400_000 + 4 * 3_600_000)).toBe("12d 4h");
    expect(formatCountdown(3 * 3_600_000 + 20 * 60_000)).toBe("3h 20m");
    expect(formatCountdown(-2 * 86_400_000)).toBe("OVERDUE 2d 0h");
  });
});
