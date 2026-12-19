/** F7 date helpers. The contract works in UTC dates: endDate must be today or later and at most 365 days ahead. */
const DAY_MS = 86_400_000;

export function todayUtc(now: number = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function maxEndDate(now: number = Date.now()): string {
  return new Date(now + 365 * DAY_MS).toISOString().slice(0, 10);
}

/** An event is Past once its end date is before today; with no end date it stays Active. */
export function isPast(endDate: string | null | undefined, now: number = Date.now()): boolean {
  return typeof endDate === "string" && endDate !== "" && endDate < todayUtc(now);
}

export function formatDay(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { dateStyle: "medium", timeZone: "UTC" });
}

export function formatEpoch(seconds: number): string {
  const d = new Date(seconds * 1000);
  return Number.isNaN(d.getTime()) ? String(seconds) : d.toLocaleDateString(undefined, { dateStyle: "medium" });
}
