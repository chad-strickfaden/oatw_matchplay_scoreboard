export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Calendar-month arithmetic in UTC. Clamps the day (Jan 31 + 1 month = Feb 28/29).
 * Returns epoch ms.
 */
export function addMonthsUTC(at: string | number, months: number): number {
  const d = new Date(at);
  const total = d.getUTCMonth() + months;
  const year = d.getUTCFullYear() + Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(
    year, month, Math.min(d.getUTCDate(), lastDay),
    d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds(),
  );
}

const etFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "numeric",
});

function etYearMonth(ms: number): { year: number; month: number } {
  const parts = etFormat.formatToParts(ms);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { year: get("year"), month: get("month") };
}

/** Calendar month in America/New_York, e.g. "2027-03". */
export function monthKey(ms: number): string {
  const { year, month } = etYearMonth(ms);
  return `${year}-${String(month).padStart(2, "0")}`;
}

/**
 * Season runs Nov 1 to Oct 31 (ET), named for the year it starts: Nov 2026 to Oct 2027 is "2026".
 */
export function seasonKey(ms: number): string {
  const { year, month } = etYearMonth(ms);
  return String(month >= 11 ? year : year - 1);
}
