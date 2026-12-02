/**
 * Shared operational-date state helpers (dynamic synthetic snapshot date).
 *
 * The selected date is the synthetic snapshot date and first day of the
 * 7-day operational period. All arithmetic is UTC calendar-date based so
 * parsing "YYYY-MM-DD" never shifts by timezone.
 *
 * Pure TypeScript: no React, no Vite APIs, safe to import from Node tests.
 */

/** Versioned localStorage key for the selected operational date. */
export const OPERATIONAL_DATE_KEY = "crewops:operational-date:v1";

/** Canonical anchor of the generated September fixture. */
export const CANONICAL_OPERATIONAL_DATE = "2026-09-14";

/** Length of the operational period in calendar days. */
export const OPERATIONAL_PERIOD_DAYS = 7;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** True for strings that are real calendar dates in YYYY-MM-DD form. */
export function isValidOperationalDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

/** Current UTC calendar date (YYYY-MM-DD). */
export function todayUtcDate(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Shift a calendar date by whole days (UTC). */
export function addDays(date: string, days: number): string {
  const t = new Date(`${date}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}

/** Seven-day operational period [start, end] for a snapshot date. */
export function operationalPeriod(date: string): { start: string; end: string } {
  return { start: date, end: addDays(date, OPERATIONAL_PERIOD_DAYS - 1) };
}

/** Snapshot timestamp for a snapshot date: D at 18:00 UTC. */
export function snapshotTimestamp(date: string): string {
  return `${date}T18:00:00Z`;
}

function utcParts(date: string): { weekday: string; day: number; month: string; monthShort: string; year: number } {
  const t = new Date(`${date}T00:00:00Z`);
  return {
    weekday: WEEKDAYS[t.getUTCDay()],
    day: t.getUTCDate(),
    month: MONTHS[t.getUTCMonth()],
    monthShort: MONTHS_SHORT[t.getUTCMonth()],
    year: t.getUTCFullYear(),
  };
}

/** "Monday, 30 November 2026". */
export function formatLongDate(date: string): string {
  const p = utcParts(date);
  return `${p.weekday}, ${p.day} ${p.month} ${p.year}`;
}

/** "30 Nov 2026". */
export function formatShortDate(date: string): string {
  const p = utcParts(date);
  return `${p.day} ${p.monthShort} ${p.year}`;
}

/** "30 Nov". */
export function formatDayMonth(date: string): string {
  const p = utcParts(date);
  return `${p.day} ${p.monthShort}`;
}

/** "30 Nov — 6 Dec 2026" (period for the snapshot date). */
export function formatPeriodRange(date: string): string {
  const { end } = operationalPeriod(date);
  const a = utcParts(date);
  const b = utcParts(end);
  return a.monthShort === b.monthShort && a.year === b.year
    ? `${a.day} — ${b.day} ${b.monthShort} ${b.year}`
    : a.year === b.year
      ? `${a.day} ${a.monthShort} — ${b.day} ${b.monthShort} ${b.year}`
      : `${a.day} ${a.monthShort} ${a.year} — ${b.day} ${b.monthShort} ${b.year}`;
}

/** "30 Nov 2026 · 18:00 UTC" snapshot label for the status bar. */
export function formatSnapshotLabel(date: string): string {
  return `${formatShortDate(date)} · 18:00 UTC`;
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function safeStorage(): StorageLike | undefined {
  try {
    if (typeof localStorage === "undefined") return undefined;
    return localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Load the persisted selection. Falls back to today's UTC date when nothing
 * valid is stored (first visit, cleared storage, or corrupt value).
 */
export function loadOperationalDate(storage: StorageLike | undefined = safeStorage()): string {
  try {
    const stored = storage?.getItem(OPERATIONAL_DATE_KEY);
    if (isValidOperationalDate(stored)) return stored;
  } catch {
    // Storage unavailable — fall through to the default.
  }
  return todayUtcDate();
}

/** Persist a validated selection; invalid values are ignored. */
export function saveOperationalDate(date: string, storage: StorageLike | undefined = safeStorage()): void {
  if (!isValidOperationalDate(date)) return;
  try {
    storage?.setItem(OPERATIONAL_DATE_KEY, date);
  } catch {
    // Storage unavailable (private mode, SSR) — selection stays in memory.
  }
}
