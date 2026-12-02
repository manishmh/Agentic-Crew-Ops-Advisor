// @vitest-environment jsdom

import React from "../frontend/node_modules/react/index.js";
import { cleanup, fireEvent, render, screen, waitFor, within } from "../frontend/node_modules/@testing-library/react/dist/index.js";
import userEvent from "../frontend/node_modules/@testing-library/user-event/dist/esm/index.js";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { MemoryRouter } from "react-router";

const startCrewOpsTour = vi.hoisted(() => vi.fn(() => true));

vi.mock("../frontend/src/onboarding/crewOpsTour", () => ({ startCrewOpsTour }));

import { AppRoutes } from "../frontend/src/app/AppRouter.js";
import { COMPACT_DISPLAY_KEY } from "../frontend/src/app/session.js";
import { OPERATIONAL_DATE_KEY, todayUtcDate } from "../frontend/src/data/operationalDate.js";
import { CREWOPS_ONBOARDING_KEY } from "../frontend/src/onboarding/onboardingStorage.js";

const TODAY = todayUtcDate();

function renderAt(entries: string[]) {
  render(
    <MemoryRouter initialEntries={entries}>
      <AppRoutes />
    </MemoryRouter>,
  );
}

function rail(): HTMLElement {
  return screen.getByRole("navigation", { name: "Global navigation" });
}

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
  Object.defineProperty(Element.prototype, "scrollTo", { configurable: true, value() {} });
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value() { this.setAttribute("open", ""); } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value() { this.removeAttribute("open"); } });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("route table", () => {
  test("root renders the overview landing and enters the app on /crewops", async () => {
    renderAt(["/"]);
    await userEvent.click(screen.getByRole("button", { name: /open operations workspace/i }));
    expect(screen.getByText("Crew recovery desk")).toBeTruthy();
  });

  test.each([
    ["/dashboard", "Operations overview"],
    ["/timeline", "Flight timeline"],
    ["/day-brief", "Your shift, in focus."],
    ["/review-queue", "Review queue"],
    ["/network", "Operational network"],
    ["/profile", "Controller profile"],
    ["/settings", "Settings"],
  ])("direct navigation to %s renders %s", (path, heading) => {
    renderAt([path]);
    expect(screen.getByRole("heading", { name: heading })).toBeTruthy();
  });

  test("direct navigation to /crewops renders the recovery desk", () => {
    renderAt(["/crewops"]);
    expect(screen.getByText("Crew recovery desk")).toBeTruthy();
  });

  test("unknown routes render a useful not-found page with a way back", async () => {
    renderAt(["/no-such-page"]);
    expect(screen.getByRole("heading", { name: "Page not found" })).toBeTruthy();
    await userEvent.click(screen.getByRole("link", { name: /open dashboard/i }));
    expect(screen.getByRole("heading", { name: "Operations overview" })).toBeTruthy();
  });

  test("query parameters and hashes do not break navigation", () => {
    renderAt(["/timeline?station=BLR#banks"]);
    expect(screen.getByRole("heading", { name: "Flight timeline" })).toBeTruthy();
  });
});

describe("persistent layout", () => {
  test("sidebar and header stay mounted across navigation without duplication", async () => {
    renderAt(["/dashboard"]);
    const header = document.querySelector(".global-header");
    const sidebar = document.querySelector(".nav-rail");
    await userEvent.click(within(rail()).getByRole("link", { name: "Operations" }));
    expect(screen.getByRole("heading", { name: "Flight timeline" })).toBeTruthy();
    await userEvent.click(within(rail()).getByRole("link", { name: "Recovery / Exceptions" }));
    expect(screen.getByRole("heading", { name: "Your shift, in focus." })).toBeTruthy();
    expect(document.querySelector(".global-header")).toBe(header);
    expect(document.querySelector(".nav-rail")).toBe(sidebar);
    expect(document.querySelectorAll(".global-header")).toHaveLength(1);
    expect(document.querySelectorAll(".nav-rail")).toHaveLength(1);
  });

  test("active navigation reflects the current route", async () => {
    renderAt(["/dashboard"]);
    expect(within(rail()).getByRole("link", { name: "Dashboard" })).toHaveProperty("ariaCurrent", "page");
    await userEvent.click(within(rail()).getByRole("link", { name: "Review Queue" }));
    expect(within(rail()).getByRole("link", { name: "Review Queue" })).toHaveProperty("ariaCurrent", "page");
    expect(within(rail()).getByRole("link", { name: "Dashboard" }).getAttribute("aria-current")).toBeNull();
  });

  test("sidebar reaches every destination with the correct page", async () => {
    renderAt(["/dashboard"]);
    const cases: Array<[string, "heading" | "text", string]> = [
      ["Operations", "heading", "Flight timeline"],
      ["Recovery / Exceptions", "heading", "Your shift, in focus."],
      ["CrewOps AI", "text", "Crew recovery desk"],
      ["Review Queue", "heading", "Review queue"],
      ["Network", "heading", "Operational network"],
      ["Settings", "heading", "Settings"],
      ["Operator profile", "heading", "Controller profile"],
      ["Dashboard", "heading", "Operations overview"],
    ];
    for (const [link, kind, name] of cases) {
      await userEvent.click(within(rail()).getByRole("link", { name: link }));
      expect(kind === "heading" ? screen.getByRole("heading", { name }) : screen.getByText(name)).toBeTruthy();
    }
  });

  test("brand and avatar shortcuts navigate without reload", async () => {
    renderAt(["/timeline"]);
    const header = document.querySelector(".global-header");
    await userEvent.click(screen.getByRole("link", { name: "home" }));
    expect(screen.getByRole("heading", { name: "Operations overview" })).toBeTruthy();
    await userEvent.click(screen.getByRole("link", { name: "Open operator profile" }));
    expect(screen.getByRole("heading", { name: "Controller profile" })).toBeTruthy();
    expect(document.querySelector(".global-header")).toBe(header);
  });

  test("command-K opens a blank CrewOps analysis from any page", async () => {
    renderAt(["/dashboard"]);
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    await waitFor(() => expect(screen.getByText("Crew recovery desk")).toBeTruthy());
  });
});

describe("session preservation across routes", () => {
  test("operational date survives navigation", async () => {
    window.localStorage.setItem(OPERATIONAL_DATE_KEY, "2026-12-04");
    renderAt(["/dashboard"]);
    const input = screen.getByLabelText("Operational snapshot date (synthetic data)") as HTMLInputElement;
    expect(input.value).toBe("2026-12-04");
    await userEvent.click(within(rail()).getByRole("link", { name: "Operations" }));
    await userEvent.click(within(rail()).getByRole("link", { name: "CrewOps AI" }));
    expect((screen.getByLabelText("Operational snapshot date (synthetic data)") as HTMLInputElement).value).toBe("2026-12-04");
    expect(window.localStorage.getItem(OPERATIONAL_DATE_KEY)).toBe("2026-12-04");
  });

  test("analysis history and date context survive navigation without resubmission", async () => {
    window.localStorage.setItem(OPERATIONAL_DATE_KEY, "2026-12-04");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(sickPayload("2026-12-04")), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    renderAt(["/crewops"]);
    await userEvent.click(screen.getByTestId("workspace-scenario-sick"));
    await waitFor(() => expect(screen.getByText((_c: string, el: Element | null) => el?.textContent === "C-1042 sick: 1 pairing(s) affected")).toBeTruthy());
    await userEvent.click(within(rail()).getByRole("link", { name: "Dashboard" }));
    expect(screen.getByRole("heading", { name: "Operations overview" })).toBeTruthy();
    await userEvent.click(within(rail()).getByRole("link", { name: "CrewOps AI" }));
    expect(screen.getByText((_c: string, el: Element | null) => el?.textContent === "C-1042 sick: 1 pairing(s) affected")).toBeTruthy();
    expect(screen.getByText("4 Dec 2026")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("profile page", () => {
  test("shows the synthetic controller identity, access, and training", () => {
    renderAt(["/profile"]);
    expect(screen.getByText("SYNTHETIC DEMO PROFILE")).toBeTruthy();
    expect(screen.getByText("A. Kumar")).toBeTruthy();
    expect(screen.getByText("OCC-2407")).toBeTruthy();
    expect(screen.getByText("BLR OCC · Crew Control Desk 2")).toBeTruthy();
    expect(screen.getByText("06:00–14:00 UTC")).toBeTruthy();
    expect(screen.getByText("Crew disruption monitoring")).toBeTruthy();
    expect(screen.getByText("Evidence and decision review")).toBeTruthy();
    expect(screen.getByText("Fatigue, rest & FDP awareness")).toBeTruthy();
    expect(screen.getByText(/permissions are not enforced/)).toBeTruthy();
    expect(screen.getByText(/does not certify operator competence/)).toBeTruthy();
  });

  test("preferences display the shared date and persist display density", async () => {
    window.localStorage.setItem(OPERATIONAL_DATE_KEY, "2026-12-04");
    renderAt(["/profile"]);
    expect(screen.getByText("2026-12-04")).toBeTruthy();
    const toggle = screen.getByRole("switch", { name: "Compact display" });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    await userEvent.click(toggle);
    expect(window.localStorage.getItem(COMPACT_DISPLAY_KEY)).toBe("1");
    expect(document.querySelector(".app-shell")?.className).toContain("compact");
    cleanup();
    renderAt(["/settings"]);
    expect(screen.getByRole("switch", { name: "Compact display" }).getAttribute("aria-checked")).toBe("true");
  });

  test("settings links and activity empty state work", async () => {
    renderAt(["/profile"]);
    expect(screen.getByText("No analyses yet this session")).toBeTruthy();
    await userEvent.click(screen.getByRole("link", { name: "Open workspace settings" }));
    expect(screen.getByRole("heading", { name: "Settings" })).toBeTruthy();
    expect(screen.getByText(TODAY)).toBeTruthy();
  });

  test("activity entries reopen with their original date context", async () => {
    window.localStorage.setItem(OPERATIONAL_DATE_KEY, "2026-12-04");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(sickPayload("2026-12-04")), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    renderAt(["/crewops"]);
    await userEvent.click(screen.getByTestId("workspace-scenario-sick"));
    await waitFor(() => expect(screen.getByText((_c: string, el: Element | null) => el?.textContent === "C-1042 sick: 1 pairing(s) affected")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Operational snapshot date (synthetic data)"), { target: { value: TODAY } });
    await userEvent.click(within(rail()).getByRole("link", { name: "Operator profile" }));
    expect(screen.getByText("What happens if C-1042 reports sick?")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Reopen" }));
    expect((screen.getByLabelText("Operational snapshot date (synthetic data)") as HTMLInputElement).value).toBe("2026-12-04");
    expect(screen.getByText((_c: string, el: Element | null) => el?.textContent === "C-1042 sick: 1 pairing(s) affected")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
