/**
 * Date-rebasing layer tests: canonical identity, offsets, temporal
 * invariants, immutability, and cache behavior.
 *
 * All tests rebase the REAL canonical dataset — no fixtures, no mocks.
 */

import { describe, expect, it, beforeAll } from "vitest";
import { resolve } from "node:path";
import { loadOperationalGraph, type LoadedDataset } from "../src/data/loader.js";
import {
  CANONICAL_SNAPSHOT_DATE,
  CANONICAL_SNAPSHOT_UTC,
  createDateGraphCache,
  dayOffsetBetween,
  deriveOperationalDate,
  isValidOperationalDate,
  normalizeOperationalDate,
  operationalPeriodFor,
  rebaseDatasetForDate,
  snapshotUtcFor,
  todayUtcDate,
} from "../src/data/rebase.js";
import { addDays, calendarDate, hoursBetween, minutesBetween, timeOfDayUtc } from "../src/data/time.js";
import { checkReserveCallout } from "../src/rules/reserve.js";

const DATA_DIR = resolve(process.cwd(), "data");

let canonical: LoadedDataset;
let canonicalJson: string;

beforeAll(() => {
  canonical = loadOperationalGraph(DATA_DIR).dataset;
  canonicalJson = JSON.stringify(canonical);
});

describe("operational date primitives", () => {
  it("anchors the canonical snapshot to 14 September 2026 at 18:00 UTC", () => {
    expect(CANONICAL_SNAPSHOT_DATE).toBe("2026-09-14");
    expect(CANONICAL_SNAPSHOT_UTC).toBe("2026-09-14T18:00:00Z");
    expect(snapshotUtcFor("2026-09-14")).toBe(CANONICAL_SNAPSHOT_UTC);
  });

  it("builds snapshot timestamps and 7-day periods from the selected date", () => {
    expect(snapshotUtcFor("2026-11-30")).toBe("2026-11-30T18:00:00Z");
    expect(operationalPeriodFor("2026-11-30")).toEqual({ start: "2026-11-30", end: "2026-12-06" });
    expect(operationalPeriodFor("2026-12-29")).toEqual({ start: "2026-12-29", end: "2027-01-04" });
  });

  it("computes whole-day offsets in both directions", () => {
    expect(dayOffsetBetween("2026-09-14", "2026-11-30")).toBe(77);
    expect(dayOffsetBetween("2026-09-14", "2026-09-01")).toBe(-13);
    expect(dayOffsetBetween("2026-09-14", "2026-09-14")).toBe(0);
  });

  it("accepts real calendar dates and rejects malformed or impossible ones", () => {
    expect(isValidOperationalDate("2026-11-30")).toBe(true);
    expect(isValidOperationalDate("2024-02-29")).toBe(true);
    for (const bad of ["", "not-a-date", "2026-13-01", "2026-02-30", "2023-02-29", "2026-9-1", "2026-09-14T18:00:00Z", " 2026-09-14", null, undefined, 20260914]) {
      expect(isValidOperationalDate(bad)).toBe(false);
    }
    expect(() => normalizeOperationalDate("2026-02-30")).toThrow(/Invalid operational date/);
    expect(normalizeOperationalDate("2026-09-14")).toBe("2026-09-14");
  });

  it("reports today's UTC date", () => {
    expect(todayUtcDate(new Date("2026-11-30T00:30:00Z"))).toBe("2026-11-30");
    expect(todayUtcDate()).toBe(new Date().toISOString().slice(0, 10));
  });
});

describe("canonical identity (offset 0)", () => {
  it("rebasing to 2026-09-14 reproduces the canonical dataset exactly", () => {
    const rebased = rebaseDatasetForDate(canonical, "2026-09-14");
    expect(rebased.dayOffset).toBe(0);
    expect(rebased.operationalDate).toBe("2026-09-14");
    expect(rebased.snapshotUtc).toBe(CANONICAL_SNAPSHOT_UTC);
    expect(rebased.graph.flights).toEqual(canonical.flights);
    expect(rebased.graph.pairings).toEqual(canonical.pairings);
    expect(rebased.graph.dutyClocks).toEqual(canonical.dutyClocks);
    expect(rebased.graph.certifications).toEqual(canonical.certifications);
    expect(rebased.graph.reserves).toEqual(canonical.reserves);
    expect(rebased.graph.riskSignals).toEqual(canonical.riskSignals);
    for (const [from, to] of rebased.flightIdMap) expect(to).toBe(from);
    expect(deriveOperationalDate(rebased.graph)).toBe("2026-09-14");
  });

  it("still allocates fresh objects at offset 0", () => {
    const rebased = rebaseDatasetForDate(canonical, "2026-09-14");
    expect(rebased.graph.flights[0]).not.toBe(canonical.flights[0]);
    expect(rebased.graph.pairings[0]).not.toBe(canonical.pairings[0]);
    expect(rebased.graph.dutyClocks[0].dailyHistory).not.toBe(canonical.dutyClocks[0].dailyHistory);
  });
});

describe("date offsets", () => {
  it("shifts forward to the spec example 2026-11-30", () => {
    const rebased = rebaseDatasetForDate(canonical, "2026-11-30");
    expect(rebased.dayOffset).toBe(77);
    expect(rebased.snapshotUtc).toBe("2026-11-30T18:00:00Z");
    expect(rebased.periodEnd).toBe("2026-12-06");
    const dates = new Set(rebased.graph.flights.map((f) => f.date));
    expect([...dates].sort()[0]).toBe("2026-11-30");
    expect([...dates].sort().at(-1)).toBe("2026-12-06");
    const dx401 = rebased.graph.flightById.get("DX401-2026-11-30");
    expect(dx401?.depUtc).toBe("2026-11-30T02:30:00Z");
    expect(dx401?.arrUtc).toBe("2026-11-30T05:15:00Z");
    // Pairing references follow the regenerated flight IDs.
    expect(rebased.graph.pairingById.get("P-2201")?.days[0].flights).toContain("DX401-2026-11-30");
  });

  it("shifts backward across a month boundary", () => {
    const rebased = rebaseDatasetForDate(canonical, "2026-09-01");
    expect(rebased.dayOffset).toBe(-13);
    expect(rebased.graph.flightById.has("DX401-2026-09-01")).toBe(true);
    const history = rebased.graph.dutyClockByCrew.get("C-1042")?.dailyHistory ?? [];
    expect(history).toHaveLength(28);
    expect(history[0].date).toBe("2026-08-05");
    expect(history.at(-1)?.date).toBe("2026-09-01");
  });

  it("crosses a year boundary", () => {
    const rebased = rebaseDatasetForDate(canonical, "2026-12-29");
    expect(rebased.graph.flightById.has("DX401-2027-01-04")).toBe(true);
    expect(rebased.graph.pairingById.get("P-2201")?.days[0].date).toBe("2026-12-29");
    const history = rebased.graph.dutyClockByCrew.get("C-1042")?.dailyHistory ?? [];
    expect(history.at(-1)?.date).toBe("2026-12-29");
    expect(rebased.graph.dutyClockByCrew.get("C-1042")?.asOfUtc).toBe("2026-12-29T18:00:00Z");
  });

  it("covers a leap day inside the operational period", () => {
    const rebased = rebaseDatasetForDate(canonical, "2024-02-26");
    expect(rebased.graph.flightById.has("DX401-2024-02-29")).toBe(true);
    expect(rebased.graph.flightById.get("DX401-2024-02-29")?.depUtc).toBe("2024-02-29T02:30:00Z");
    const history = rebased.graph.dutyClockByCrew.get("C-1042")?.dailyHistory ?? [];
    expect(history).toHaveLength(28);
    expect(history.at(-1)?.date).toBe("2024-02-26");
    // And a snapshot directly on the leap day.
    const leap = rebaseDatasetForDate(canonical, "2024-02-29");
    expect(leap.graph.flightById.has("DX401-2024-02-29")).toBe(true);
    expect(leap.periodEnd).toBe("2024-03-06");
  });
});

describe("temporal invariants", () => {
  const targets = ["2026-11-30", "2026-09-01", "2026-12-29", "2024-02-29"];

  it.each(targets)("preserves durations, times of day, and orderings for %s", (target) => {
    const rebased = rebaseDatasetForDate(canonical, target);
    const offset = dayOffsetBetween(CANONICAL_SNAPSHOT_DATE, target);

    // Flight durations + times of day unchanged; dates shifted.
    for (let i = 0; i < canonical.flights.length; i++) {
      const before = canonical.flights[i];
      const after = rebased.graph.flights[i];
      expect(hoursBetween(after.depUtc, after.arrUtc)).toBeCloseTo(hoursBetween(before.depUtc, before.arrUtc), 9);
      expect(timeOfDayUtc(after.depUtc)).toBe(timeOfDayUtc(before.depUtc));
      expect(timeOfDayUtc(after.arrUtc)).toBe(timeOfDayUtc(before.arrUtc));
      expect(after.date).toBe(addDays(before.date, offset));
      expect(after.flightNo).toBe(before.flightNo);
      expect(after.aircraft).toBe(before.aircraft);
      expect(after.blockHours).toBe(before.blockHours);
    }

    // Pairing report→release durations unchanged.
    for (let i = 0; i < canonical.pairings.length; i++) {
      const before = canonical.pairings[i];
      const after = rebased.graph.pairings[i];
      expect(after.pairingId).toBe(before.pairingId);
      expect(after.days).toHaveLength(before.days.length);
      for (let d = 0; d < before.days.length; d++) {
        expect(minutesBetween(after.days[d].reportUtc, after.days[d].releaseUtc))
          .toBe(minutesBetween(before.days[d].reportUtc, before.days[d].releaseUtc));
        expect(after.days[d].date).toBe(addDays(before.days[d].date, offset));
        expect(after.days[d].flights).toHaveLength(before.days[d].flights.length);
      }
    }

    // Daily history: same length, same values in order, dates shifted, ends on D.
    for (let i = 0; i < canonical.dutyClocks.length; i++) {
      const before = canonical.dutyClocks[i];
      const after = rebased.graph.dutyClocks[i];
      expect(after.dailyHistory).toHaveLength(28);
      expect(after.dailyHistory.at(-1)?.date).toBe(target);
      for (let d = 0; d < 28; d++) {
        expect(after.dailyHistory[d].date).toBe(addDays(before.dailyHistory[d].date, offset));
        expect(after.dailyHistory[d].dutyHours).toBe(before.dailyHistory[d].dutyHours);
        expect(after.dailyHistory[d].flightHours).toBe(before.dailyHistory[d].flightHours);
      }
      expect(after.dutyHours7d).toBe(before.dutyHours7d);
      expect(after.flightHours28d).toBe(before.flightHours28d);
      expect(after.asOfUtc).toBe(snapshotUtcFor(target));
    }

    // Relative rest intervals unchanged (last_rest_ended → first rostered report).
    for (const clock of rebased.graph.dutyClocks) {
      const pairings = rebased.graph.pairingsByCrew.get(clock.crewId) ?? [];
      if (pairings.length === 0) continue;
      const firstReport = pairings.flatMap((p) => p.days.map((d) => d.reportUtc)).sort()[0];
      const beforeClock = canonical.dutyClocks.find((c) => c.crewId === clock.crewId)!;
      const beforePairings = canonical.pairings.filter((p) => p.crew.some((a) => a.crewId === clock.crewId));
      const beforeFirst = beforePairings.flatMap((p) => p.days.map((d) => d.reportUtc)).sort()[0];
      expect(minutesBetween(clock.lastRestEnded, firstReport)).toBe(minutesBetween(beforeClock.lastRestEnded, beforeFirst));
    }

    // Certification expiry keeps its relative position to duty dates.
    const beforeCert = canonical.certifications.find((c) => c.crewId === "C-5417" && c.certType === "recurrent_training")!;
    const afterCert = rebased.graph.certificationsByCrew.get("C-5417")?.find((c) => c.certType === "recurrent_training")!;
    expect(afterCert.validTo).toBe(addDays(beforeCert.validTo, offset));
    const afterDuty = (rebased.graph.pairingsByCrew.get("C-5417") ?? []).flatMap((p) => p.days.map((d) => d.date)).sort();
    const beforeDuty = canonical.pairings.filter((p) => p.crew.some((a) => a.crewId === "C-5417")).flatMap((p) => p.days.map((d) => d.date)).sort();
    expect(afterDuty.map((d) => dayOffsetBetween(afterCert.validTo, d))).toEqual(beforeDuty.map((d) => dayOffsetBetween(beforeCert.validTo, d)));

    // Reserve windows: same wall-clock window, shifted dates, same legality.
    for (let i = 0; i < canonical.reserves.length; i++) {
      const before = canonical.reserves[i];
      const after = rebased.graph.reserves[i];
      expect(after.oncallWindowUtc).toEqual(before.oncallWindowUtc);
      expect(after.dates).toEqual(before.dates.map((d) => addDays(d, offset)));
    }
    const canonicalGraph = loadOperationalGraph(DATA_DIR).graph;
    expect(checkReserveCallout(rebased.graph, "C-3310", "P-2291").passed)
      .toBe(checkReserveCallout(canonicalGraph, "C-3310", "P-2291").passed);

    // Cross-references stay valid: every pairing flight resolves in the graph.
    for (const pairing of rebased.graph.pairings) {
      for (const day of pairing.days) {
        for (const flightId of day.flights) {
          const flight = rebased.graph.flightById.get(flightId);
          expect(flight).toBeDefined();
          expect(flight?.date).toBe(day.date);
        }
      }
    }
    // Risk-signal snapshots move with the timeline.
    expect(rebased.graph.riskByCrew.get("C-1042")?.asOfUtc).toBe(snapshotUtcFor(target));
    // Stable identifiers are preserved.
    expect(rebased.graph.pairingById.has("P-2291")).toBe(true);
    expect(rebased.graph.crewById.has("C-1042")).toBe(true);
    expect(calendarDate(rebased.graph.flightById.get(`DX401-${target}`)?.depUtc ?? "")).toBe(target);
  });
});

describe("immutability", () => {
  it("never mutates the canonical dataset", () => {
    rebaseDatasetForDate(canonical, "2026-11-30");
    rebaseDatasetForDate(canonical, "2024-02-29");
    rebaseDatasetForDate(canonical, "2026-12-29");
    expect(JSON.stringify(canonical)).toBe(canonicalJson);
  });

  it("keeps different selected dates independent", () => {
    const first = rebaseDatasetForDate(canonical, "2026-11-30");
    const second = rebaseDatasetForDate(canonical, "2026-09-01");
    expect(first.graph.flights[0].date).toBe("2026-11-30");
    expect(second.graph.flights[0].date).toBe("2026-09-01");
    expect(first.graph.flights).not.toBe(second.graph.flights);
    expect(first.graph.flightById.get("DX401-2026-11-30")).toBeDefined();
    expect(second.graph.flightById.get("DX401-2026-11-30")).toBeUndefined();
  });
});

describe("per-date graph cache", () => {
  it("returns the same instance on hits and equivalent results on misses", () => {
    const cache = createDateGraphCache(canonical);
    const a = cache.get("2026-11-30");
    expect(cache.get("2026-11-30")).toBe(a);
    expect(cache.size()).toBe(1);
    expect(cache.has("2026-11-30")).toBe(true);
    cache.clear();
    expect(cache.has("2026-11-30")).toBe(false);
    const b = cache.get("2026-11-30");
    expect(b).not.toBe(a);
    expect(b.graph.flights).toEqual(a.graph.flights);
    expect(b.graph.pairings).toEqual(a.graph.pairings);
    expect(b.snapshotUtc).toBe(a.snapshotUtc);
  });

  it("stays bounded under many distinct dates", () => {
    const cache = createDateGraphCache(canonical, 3);
    for (let day = 1; day <= 10; day++) {
      cache.get(`2026-10-${String(day).padStart(2, "0")}`);
    }
    expect(cache.size()).toBe(3);
    expect(cache.has("2026-10-10")).toBe(true);
    expect(cache.has("2026-10-01")).toBe(false);
    // Evicted dates recompute identically.
    expect(cache.get("2026-10-01").graph.flights[0].date).toBe("2026-10-01");
  });

  it("rejects invalid dates without caching them", () => {
    const cache = createDateGraphCache(canonical);
    expect(() => cache.get("2026-02-30")).toThrow(/Invalid operational date/);
    expect(cache.size()).toBe(0);
  });
});
