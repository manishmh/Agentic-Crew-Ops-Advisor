/**
 * Canonical-data date rebasing (dynamic operational date).
 *
 * The generated September dataset stays the immutable canonical fixture.
 * This module builds a date-adjusted in-memory view for any selected
 * snapshot date D, preserving every temporal invariant of the original
 * synthetic timeline:
 *
 *   - snapshot timestamp becomes D at 18:00 UTC,
 *   - the 7-day operational period becomes D..D+6,
 *   - the 28-day duty history ends on D,
 *   - every timestamp keeps its time of day (whole-calendar-day shifts),
 *   - durations, gaps, orderings, costs, qualifications and all
 *     non-temporal values are unchanged.
 *
 * The transform is schema-aware: only known date-bearing fields move.
 * Canonical objects are never mutated — every collection is rebuilt.
 */

import type {
  Certification,
  Crew,
  DateStr,
  DutyClock,
  Flight,
  FlightId,
  IsoUtc,
  Pairing,
  Reserve,
  RiskSignal,
} from "../domain/types.js";
import type { LoadedDataset } from "./loader.js";
import { addDays, addMinutes, parseDate } from "./time.js";
import { buildOperationalGraph, type OperationalGraph } from "./graph.js";

/** Canonical snapshot date: first day of the generated operational week. */
export const CANONICAL_SNAPSHOT_DATE: DateStr = "2026-09-14";
/** Canonical snapshot timestamp ("now" in the generated fixture). */
export const CANONICAL_SNAPSHOT_UTC: IsoUtc = "2026-09-14T18:00:00Z";
/** Snapshot time of day (UTC) preserved for every selected date. */
export const SNAPSHOT_HOUR_UTC = 18;
/** Length of the operational period in calendar days. */
export const OPERATIONAL_PERIOD_DAYS = 7;
/** Default cap for the per-date graph cache (bounded memory). */
export const DEFAULT_GRAPH_CACHE_SIZE = 8;

/** True for strings that are real calendar dates in YYYY-MM-DD form. */
export function isValidOperationalDate(value: unknown): value is DateStr {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

/**
 * Narrow an unknown value to a valid operational date.
 * Throws on missing/malformed/impossible dates (e.g. 2026-02-30).
 */
export function normalizeOperationalDate(value: unknown): DateStr {
  if (!isValidOperationalDate(value)) {
    throw new Error(`Invalid operational date: ${JSON.stringify(value)} (expected a real YYYY-MM-DD calendar date)`);
  }
  return value;
}

/** Current UTC calendar date (YYYY-MM-DD). */
export function todayUtcDate(now: Date = new Date()): DateStr {
  return now.toISOString().slice(0, 10);
}

/** Snapshot timestamp for a selected date: D at 18:00 UTC. */
export function snapshotUtcFor(operationalDate: DateStr): IsoUtc {
  return `${normalizeOperationalDate(operationalDate)}T${String(SNAPSHOT_HOUR_UTC).padStart(2, "0")}:00:00Z`;
}

/** Seven-day operational period [start, end] for a selected snapshot date. */
export function operationalPeriodFor(operationalDate: DateStr): { start: DateStr; end: DateStr } {
  const start = normalizeOperationalDate(operationalDate);
  return { start, end: addDays(start, OPERATIONAL_PERIOD_DAYS - 1) };
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export function dayOffsetBetween(from: DateStr, to: DateStr): number {
  return Math.round((parseDate(to) - parseDate(from)) / 86_400_000);
}

/** Derive the snapshot date a graph was built for (earliest flight date). */
export function deriveOperationalDate(graph: OperationalGraph): DateStr {
  let earliest: DateStr | undefined;
  for (const flight of graph.flights) {
    if (earliest === undefined || flight.date < earliest) earliest = flight.date;
  }
  if (!earliest) throw new Error("Cannot derive operational date: graph has no flights");
  return earliest;
}

/** Shift a timestamp by whole calendar days, preserving time of day. */
function shiftTimestamp(ts: IsoUtc, offsetDays: number): IsoUtc {
  return offsetDays === 0 ? ts : addMinutes(ts, offsetDays * 1440);
}

/** Shift a calendar date by whole days. */
function shiftDate(date: DateStr, offsetDays: number): DateStr {
  return offsetDays === 0 ? date : addDays(date, offsetDays);
}

/** Canonical flight IDs embed their date: "DX412-2026-09-14". */
const FLIGHT_ID_PATTERN = /^(DX\d+)-(\d{4}-\d{2}-\d{2})$/;

function shiftFlightId(flightId: FlightId, offsetDays: number): FlightId {
  if (offsetDays === 0) return flightId;
  const match = FLIGHT_ID_PATTERN.exec(flightId);
  if (!match) return flightId;
  return `${match[1]}-${shiftDate(match[2], offsetDays)}`;
}

function rebaseFlights(flights: readonly Flight[], offsetDays: number): { flights: Flight[]; flightIdMap: Map<FlightId, FlightId> } {
  const flightIdMap = new Map<FlightId, FlightId>();
  const rebased = flights.map((flight) => {
    const flightId = shiftFlightId(flight.flightId, offsetDays);
    flightIdMap.set(flight.flightId, flightId);
    return {
      ...flight,
      flightId,
      date: shiftDate(flight.date, offsetDays),
      depUtc: shiftTimestamp(flight.depUtc, offsetDays),
      arrUtc: shiftTimestamp(flight.arrUtc, offsetDays),
    };
  });
  return { flights: rebased, flightIdMap };
}

function rebasePairings(
  pairings: readonly Pairing[],
  offsetDays: number,
  flightIdMap: Map<FlightId, FlightId>,
): Pairing[] {
  return pairings.map((pairing) => ({
    ...pairing,
    days: pairing.days.map((day) => ({
      date: shiftDate(day.date, offsetDays),
      flights: day.flights.map((flightId) => flightIdMap.get(flightId) ?? flightId),
      reportUtc: shiftTimestamp(day.reportUtc, offsetDays),
      releaseUtc: shiftTimestamp(day.releaseUtc, offsetDays),
    })),
    crew: pairing.crew.map((assignment) => ({ ...assignment })),
  }));
}

function rebaseDutyClocks(clocks: readonly DutyClock[], offsetDays: number): DutyClock[] {
  return clocks.map((clock) => ({
    ...clock,
    asOfUtc: shiftTimestamp(clock.asOfUtc, offsetDays),
    lastRestEnded: shiftTimestamp(clock.lastRestEnded, offsetDays),
    dailyHistory: clock.dailyHistory.map((day) => ({ ...day, date: shiftDate(day.date, offsetDays) })),
  }));
}

function rebaseCertifications(certs: readonly Certification[], offsetDays: number): Certification[] {
  return certs.map((cert) => ({
    ...cert,
    validFrom: shiftDate(cert.validFrom, offsetDays),
    validTo: shiftDate(cert.validTo, offsetDays),
  }));
}

function rebaseReserves(reserves: readonly Reserve[], offsetDays: number): Reserve[] {
  return reserves.map((reserve) => ({
    ...reserve,
    dates: reserve.dates.map((date) => shiftDate(date, offsetDays)),
    oncallWindowUtc: { ...reserve.oncallWindowUtc },
  }));
}

function rebaseRiskSignals(signals: readonly RiskSignal[], offsetDays: number): RiskSignal[] {
  return signals.map((signal) => ({
    ...signal,
    asOfUtc: shiftTimestamp(signal.asOfUtc, offsetDays),
    drivers: [...signal.drivers],
  }));
}

function rebaseCrews(crews: readonly Crew[]): Crew[] {
  // Crews carry no dates; copy defensively so cached graphs never alias
  // canonical objects.
  return crews.map((crew) => ({ ...crew, ratings: [...crew.ratings] }));
}

export interface RebasedDataset {
  operationalDate: DateStr;
  snapshotUtc: IsoUtc;
  periodEnd: DateStr;
  /** Whole calendar days from the canonical snapshot to the selected date. */
  dayOffset: number;
  /** Canonical flight ID → rebased flight ID (identity when offset is 0). */
  flightIdMap: Map<FlightId, FlightId>;
  graph: OperationalGraph;
}

/**
 * Build the date-adjusted dataset + operational graph for `operationalDate`.
 * Pure: the canonical dataset is never mutated, and every call returns
 * freshly allocated collections.
 */
export function rebaseDatasetForDate(canonical: LoadedDataset, operationalDate: DateStr): RebasedDataset {
  const selected = normalizeOperationalDate(operationalDate);
  const dayOffset = dayOffsetBetween(CANONICAL_SNAPSHOT_DATE, selected);
  const { flights, flightIdMap } = rebaseFlights(canonical.flights, dayOffset);
  const graph = buildOperationalGraph({
    crews: rebaseCrews(canonical.crews),
    flights,
    pairings: rebasePairings(canonical.pairings, dayOffset, flightIdMap),
    dutyClocks: rebaseDutyClocks(canonical.dutyClocks, dayOffset),
    certifications: rebaseCertifications(canonical.certifications, dayOffset),
    reserves: rebaseReserves(canonical.reserves, dayOffset),
    riskSignals: rebaseRiskSignals(canonical.riskSignals, dayOffset),
    rules: canonical.rules.map((rule) => ({ ...rule, params: rule.params ? { ...rule.params } : undefined })),
    ruleDefinitions: { ...canonical.ruleDefinitions },
    timeConvention: canonical.timeConvention,
    costs: { ...canonical.costs },
  });
  return {
    operationalDate: selected,
    snapshotUtc: snapshotUtcFor(selected),
    periodEnd: operationalPeriodFor(selected).end,
    dayOffset,
    flightIdMap,
    graph,
  };
}

export interface DateGraphCache {
  /** Date-adjusted dataset for `operationalDate` (LRU-cached). */
  get(operationalDate: string): RebasedDataset;
  size(): number;
  has(operationalDate: string): boolean;
  clear(): void;
}

/**
 * Bounded LRU cache of date-adjusted graphs over one canonical dataset.
 * Each entry is internally consistent and immutable by convention (the
 * deterministic pipeline never mutates graph objects), so concurrent
 * requests for different dates cannot contaminate each other.
 */
export function createDateGraphCache(canonical: LoadedDataset, maxEntries: number = DEFAULT_GRAPH_CACHE_SIZE): DateGraphCache {
  const cap = Math.max(1, Math.floor(maxEntries));
  const entries = new Map<string, RebasedDataset>();
  return {
    get(operationalDate: string): RebasedDataset {
      const selected = normalizeOperationalDate(operationalDate);
      const hit = entries.get(selected);
      if (hit) {
        entries.delete(selected);
        entries.set(selected, hit);
        return hit;
      }
      const rebased = rebaseDatasetForDate(canonical, selected);
      entries.set(selected, rebased);
      while (entries.size > cap) {
        const oldest = entries.keys().next();
        if (oldest.done) break;
        entries.delete(oldest.value);
      }
      return rebased;
    },
    size(): number {
      return entries.size;
    },
    has(operationalDate: string): boolean {
      return isValidOperationalDate(operationalDate) && entries.has(operationalDate);
    },
    clear(): void {
      entries.clear();
    },
  };
}
