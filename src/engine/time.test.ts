import { describe, expect, it } from "vitest";
import { addMonthsUTC, monthKey, seasonKey } from "./time";

describe("time helpers", () => {
  it("adds calendar months and clamps the day", () => {
    expect(new Date(addMonthsUTC("2027-01-31T12:00:00Z", 1)).toISOString()).toBe("2027-02-28T12:00:00.000Z");
    expect(new Date(addMonthsUTC("2027-01-15T12:00:00Z", 10)).toISOString()).toBe("2027-11-15T12:00:00.000Z");
    expect(new Date(addMonthsUTC("2027-11-30T00:00:00Z", 3)).toISOString()).toBe("2028-02-29T00:00:00.000Z");
  });

  it("buckets months in America/New_York", () => {
    expect(monthKey(Date.parse("2027-02-01T04:59:00Z"))).toBe("2027-01"); // 11:59 PM EST Jan 31
    expect(monthKey(Date.parse("2027-02-01T05:00:00Z"))).toBe("2027-02");
  });

  it("starts a season Nov 1 ET", () => {
    expect(seasonKey(Date.parse("2027-11-01T03:59:00Z"))).toBe("2026"); // Oct 31 11:59 PM EDT
    expect(seasonKey(Date.parse("2027-11-01T04:00:00Z"))).toBe("2027");
    expect(seasonKey(Date.parse("2027-03-10T12:00:00Z"))).toBe("2026");
  });
});
