import { createContext, useContext } from "react";
import type { AssistantMessage, RecoveryOption, Scenario, ScenarioId } from "../types/operations";

/** Stable client-side routes for the application layout. */
export const routes = {
  overview: "/",
  dashboard: "/dashboard",
  timeline: "/timeline",
  dayBrief: "/day-brief",
  crewOps: "/crewops",
  reviewQueue: "/review-queue",
  network: "/network",
  profile: "/profile",
  settings: "/settings",
} as const;

/**
 * App-level session state shared across routes. The state itself lives in
 * the persistent AppShell layout; pages consume it through this context so
 * navigating never resets the operational date or analysis history.
 */
export interface SessionValue {
  operationalDate: string;
  setOperationalDate: (date: string) => void;
  messages: AssistantMessage[];
  activeId: number | undefined;
  setActiveId: (id: number | undefined) => void;
  activeScenario: Scenario | undefined;
  runQuery: (question: string) => Promise<boolean>;
  runScenario: (id: ScenarioId) => void;
  startBlankAnalysis: () => void;
  reopenAnalysis: (id: number) => void;
  submitting: boolean;
  focusToken: number;
  compact: boolean;
  setCompact: (compact: boolean) => void;
  openEvidence: (option: RecoveryOption, scenario: Scenario) => void;
  openArchitecture: () => void;
}

export const SessionContext = createContext<SessionValue | undefined>(undefined);

export function useSession(): SessionValue {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession must be used inside the application layout");
  return session;
}

/** Versioned localStorage key for the compact-display preference. */
export const COMPACT_DISPLAY_KEY = "crewops:compact-display:v1";

export function loadCompactDisplay(): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    return localStorage.getItem(COMPACT_DISPLAY_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveCompactDisplay(compact: boolean): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(COMPACT_DISPLAY_KEY, compact ? "1" : "0");
  } catch {
    // Storage unavailable — preference stays in memory.
  }
}
