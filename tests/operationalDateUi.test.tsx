// @vitest-environment jsdom

import React from "../frontend/node_modules/react/index.js";
import { cleanup, fireEvent, render, screen, waitFor, within } from "../frontend/node_modules/@testing-library/react/dist/index.js";
import userEvent from "../frontend/node_modules/@testing-library/user-event/dist/esm/index.js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const startCrewOpsTour = vi.hoisted(() => vi.fn(() => true));

vi.mock("../frontend/src/onboarding/crewOpsTour", () => ({ startCrewOpsTour }));

import { MemoryRouter } from "react-router";
import { AppRoutes } from "../frontend/src/app/AppRouter.js";
import { CREWOPS_ONBOARDING_KEY } from "../frontend/src/onboarding/onboardingStorage.js";
import {
  OPERATIONAL_DATE_KEY,
  addDays,
  formatDayMonth,
  formatLongDate,
  formatPeriodRange,
  formatShortDate,
  formatSnapshotLabel,
  isValidOperationalDate,
  loadOperationalDate,
  saveOperationalDate,
  todayUtcDate,
} from "../frontend/src/data/operationalDate.js";
import { getLiveScenarios, liveScenarios } from "../frontend/src/data/project.js";

const TODAY = todayUtcDate();

function fakeStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    snapshot: () => Object.fromEntries(store),
  };
}

describe("operational-date helpers", () => {
  test("validates real calendar dates only", () => {
    expect(isValidOperationalDate("2026-11-30")).toBe(true);
    expect(isValidOperationalDate("2024-02-29")).toBe(true);
    for (const bad of ["", "2026-02-30", "2023-02-29", "2026-13-01", "30-11-2026", null, undefined]) {
      expect(isValidOperationalDate(bad)).toBe(false);
    }
  });

  test("adds days across month, year, and leap boundaries", () => {
    expect(addDays("2026-11-30", 6)).toBe("2026-12-06");
    expect(addDays("2026-12-29", 6)).toBe("2027-01-04");
    expect(addDays("2024-02-26", 3)).toBe("2024-02-29");
    expect(addDays("2026-09-14", -13)).toBe("2026-09-01");
  });

  test("formats dates deterministically in UTC", () => {
    expect(formatLongDate("2026-11-30")).toBe("Monday, 30 November 2026");
    expect(formatShortDate("2026-11-30")).toBe("30 Nov 2026");
    expect(formatDayMonth("2026-11-30")).toBe("30 Nov");
    expect(formatPeriodRange("2026-11-30")).toBe("30 Nov — 6 Dec 2026");
    expect(formatPeriodRange("2026-09-14")).toBe("14 — 20 Sep 2026");
    expect(formatSnapshotLabel("2026-11-30")).toBe("30 Nov 2026 · 18:00 UTC");
  });

  test("loads persisted dates and falls back to today when missing or invalid", () => {
    expect(loadOperationalDate(fakeStorage({ [OPERATIONAL_DATE_KEY]: "2026-11-30" }))).toBe("2026-11-30");
    expect(loadOperationalDate(fakeStorage())).toBe(TODAY);
    expect(loadOperationalDate(fakeStorage({ [OPERATIONAL_DATE_KEY]: "2026-02-30" }))).toBe(TODAY);
    expect(loadOperationalDate(fakeStorage({ [OPERATIONAL_DATE_KEY]: "" }))).toBe(TODAY);
    expect(loadOperationalDate(undefined)).toBe(TODAY);
  });

  test("persists only valid dates", () => {
    const storage = fakeStorage();
    saveOperationalDate("2026-11-30", storage);
    expect(storage.snapshot()[OPERATIONAL_DATE_KEY]).toBe("2026-11-30");
    saveOperationalDate("bogus", storage);
    expect(storage.snapshot()[OPERATIONAL_DATE_KEY]).toBe("2026-11-30");
  });

  test("derives guided scenarios with the joint date at snapshot + 4", () => {
    expect(getLiveScenarios("2026-09-14").map((s) => s.query)).toEqual(liveScenarios.map((s) => s.query));
    const scenarios = getLiveScenarios("2026-11-30");
    expect(scenarios).toHaveLength(5);
    expect(scenarios.find((s) => s.id === "multi")?.query).toBe("C-3940 and C-1938 report sick on 2026-12-04");
    expect(scenarios.find((s) => s.id === "sick")?.query).toBe("What happens if C-1042 reports sick?");
  });
});

describe("global date selector", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem(CREWOPS_ONBOARDING_KEY, "completed");
    startCrewOpsTour.mockClear();
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value() { this.setAttribute("open", ""); },
    });
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
      configurable: true,
      value() { this.removeAttribute("open"); },
    });
    Object.defineProperty(Element.prototype, "scrollTo", {
      configurable: true,
      value() {},
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  async function enterWorkspace() {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: /open operations workspace/i }));
  }

  function dateInput(): HTMLInputElement {
    return screen.getByLabelText("Operational snapshot date (synthetic data)") as HTMLInputElement;
  }

  async function goWorkspace(name: RegExp) {
    const nav = screen.getByRole("navigation", { name: "Workspaces" });
    await userEvent.click(within(nav).getByRole("link", { name }));
  }

  test("first visit defaults to today's UTC date inside the existing header", async () => {
    await enterWorkspace();
    expect(dateInput().value).toBe(TODAY);
    // The selector lives in the single global header — no new top bar.
    const headers = document.querySelectorAll(".global-header");
    expect(headers).toHaveLength(1);
    expect(headers[0].querySelector(".op-date")).not.toBeNull();
    expect(document.querySelectorAll(".date-toolbar")).toHaveLength(1);
  });

  test("restores a persisted selection and falls back on invalid values", async () => {
    window.localStorage.setItem(OPERATIONAL_DATE_KEY, "2026-12-04");
    await enterWorkspace();
    expect(dateInput().value).toBe("2026-12-04");
    await goWorkspace(/^dashboard$/i);
    expect(screen.getByText("4 — 10 Dec 2026")).toBeTruthy();
    cleanup();

    window.localStorage.setItem(OPERATIONAL_DATE_KEY, "not-a-date");
    await enterWorkspace();
    expect(dateInput().value).toBe(TODAY);
  });

  test("manual selection persists and updates period, footer, and Today reset", async () => {
    await enterWorkspace();
    fireEvent.change(dateInput(), { target: { value: "2026-12-04" } });
    expect(window.localStorage.getItem(OPERATIONAL_DATE_KEY)).toBe("2026-12-04");
    expect(dateInput().value).toBe("2026-12-04");

    await goWorkspace(/^dashboard$/i);
    expect(screen.getByText(/Friday, 4 December 2026/)).toBeTruthy();
    expect(screen.getByText("4 — 10 Dec 2026")).toBeTruthy();
    expect(screen.getByText(/4 Dec 2026 · 18:00 UTC/)).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: /reset operational date to today/i }));
    expect(dateInput().value).toBe(TODAY);
    expect(window.localStorage.getItem(OPERATIONAL_DATE_KEY)).toBe(TODAY);
  });

  test("shares the selection across Dashboard, Timeline, and Day Brief", async () => {
    window.localStorage.setItem(OPERATIONAL_DATE_KEY, "2026-12-29");
    await enterWorkspace();
    await goWorkspace(/^dashboard$/i);
    expect(screen.getByText(/Tuesday, 29 December 2026/)).toBeTruthy();
    await goWorkspace(/^timeline$/i);
    expect(screen.getByText("29 Dec · UTC")).toBeTruthy();
    await goWorkspace(/^day brief$/i);
    expect(screen.getByText(/29 Dec · BLR Operations/)).toBeTruthy();
    // Certification brief keeps canonical offsets: expiry D+3, duty D+5.
    expect(screen.getByText(/valid through 1 Jan/)).toBeTruthy();
    expect(screen.getByText(/assignment on 3 Jan is affected/)).toBeTruthy();
  });

  test("scenario cards use the dynamic joint date", async () => {
    window.localStorage.setItem(OPERATIONAL_DATE_KEY, "2026-11-30");
    await enterWorkspace();
    expect(screen.getByTestId("workspace-scenario-multi")).toHaveProperty("textContent", expect.stringContaining("2026-12-04"));
  });
});

describe("history and stale results", () => {
  const sickPayload = (operationalDate: string) => ({
    success: true,
    operationalDate,
    intent: { type: "SICK_CREW" },
    entities: { crewId: "C-1042", pairingIds: ["P-2291"] },
    summary: "C-1042 sick: 1 pairing(s) affected",
    consequences: { recoveryRequired: true, affectedPairings: [{ pairingId: "P-2291", role: "Captain", dutyDates: ["2026-12-04"], flightIds: ["DX412-2026-12-04"], aircraftTypes: ["A320"], recoveryAvailable: true }] },
    recovery: {
      recommended: { crewId: "C-3310", crewName: "M. Rao", role: "Captain", base: "BLR", kind: "cover", method: "reserve", pairingId: "P-2291", legal: true, legalityEvaluated: true, cost: { currency: "INR", total: 18500, components: [{ type: "reserve_callout", amount: 18500 }] }, delayMinutes: 0, affectedFlightIds: ["DX412-2026-12-04"] },
      alternatives: [],
      rejected: [],
      cancellationFallbacks: [],
    },
    evidence: [],
    warnings: [],
    assumptions: [],
  });

  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem(CREWOPS_ONBOARDING_KEY, "completed");
    startCrewOpsTour.mockClear();
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value() { this.setAttribute("open", ""); },
    });
    Object.defineProperty(HTMLDialogElement.prototype, "close", {
      configurable: true,
      value() { this.removeAttribute("open"); },
    });
    Object.defineProperty(Element.prototype, "scrollTo", {
      configurable: true,
      value() {},
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  test("sends the selected date, dates history, and marks stale results without resubmitting", async () => {
    window.localStorage.setItem(OPERATIONAL_DATE_KEY, "2026-12-04");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(sickPayload("2026-12-04")), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppRoutes />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: /open operations workspace/i }));
    await userEvent.click(screen.getByTestId("workspace-scenario-sick"));
    await waitFor(() => expect(screen.getByText((_content: string, element: Element | null) => element?.textContent === "C-1042 sick: 1 pairing(s) affected")).toBeTruthy());

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      question: "What happens if C-1042 reports sick?",
      operationalDate: "2026-12-04",
    });
    // History carries the result's date.
    expect(screen.getByText("4 Dec 2026")).toBeTruthy();

    // Changing the date marks the old result instead of misrepresenting it.
    fireEvent.change(screen.getByLabelText("Operational snapshot date (synthetic data)"), { target: { value: TODAY } });
    await waitFor(() => expect(screen.getByText(/was computed for/)).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Reopening the history entry restores its original date context.
    await userEvent.click(screen.getByTitle("Computed for snapshot 2026-12-04"));
    expect((screen.getByLabelText("Operational snapshot date (synthetic data)") as HTMLInputElement).value).toBe("2026-12-04");
    expect(screen.queryByText(/was computed for/)).toBeNull();
  });
});
