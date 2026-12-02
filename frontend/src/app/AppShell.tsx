import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowRight, CalendarDays, ChevronLeft, Clock3, GitBranch, LayoutDashboard, ShieldCheck, Sparkles, X } from "lucide-react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { CrewOpsApiError, queryAgent } from "../api/crewops";
import { Architecture } from "../components/ProjectOverview";
import { EvidenceDrawer } from "../components/crewops/EvidenceDrawer";
import { Sidebar } from "../components/layout/Sidebar";
import { TopBar } from "../components/layout/TopBar";
import { Badge, Modal } from "../components/ui";
import { formatPeriodRange, formatShortDate, formatSnapshotLabel, loadOperationalDate, saveOperationalDate } from "../data/operationalDate";
import { getLiveScenarios, product } from "../data/project";
import { CrewOpsWelcome } from "../onboarding/CrewOpsWelcome";
import { startCrewOpsTour } from "../onboarding/crewOpsTour";
import { markOnboardingSkipped, shouldShowOnboardingWelcome } from "../onboarding/onboardingStorage";
import type { AssistantMessage, RecoveryOption, Scenario, ScenarioId } from "../types/operations";
import { loadCompactDisplay, routes, saveCompactDisplay, SessionContext, type SessionValue } from "./session";

const tabs: { name: string; to: string; icon: typeof LayoutDashboard; live?: boolean }[] = [
  { name: "Dashboard", to: routes.dashboard, icon: LayoutDashboard },
  { name: "Timeline", to: routes.timeline, icon: Activity },
  { name: "Day Brief", to: routes.dayBrief, icon: CalendarDays },
  { name: "CrewOps AI", to: routes.crewOps, icon: Sparkles, live: true },
];

function errorPresentation(error: unknown) {
  const message = error instanceof Error ? error.message : "CrewOps analysis failed unexpectedly. Please try again.";
  if (!(error instanceof CrewOpsApiError)) return { state: "error" as const, title: "Analysis unavailable", message };
  const titles = { network: "Analysis service unavailable", backend: "Analysis request unsuccessful", malformed: "Unexpected service response", empty: "No affected duties returned", clarification: "Clarification needed", unsupported: "Unsupported request" } as const;
  return { state: error.kind === "empty" ? "empty" as const : "error" as const, title: titles[error.kind], message };
}

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const [architecture, setArchitecture] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [activeId, setActiveId] = useState<number>();
  const [submitting, setSubmitting] = useState(false);
  const [focusToken, setFocusToken] = useState(0);
  const messageId = useRef(0);
  const submittingRef = useRef(false);
  const [evidence, setEvidence] = useState<{ option: RecoveryOption; scenario: Scenario }>();
  const [helpOpen, setHelpOpen] = useState(false);
  const [compact, setCompactState] = useState(loadCompactDisplay);
  const setCompact = useCallback((next: boolean) => {
    setCompactState(next);
    saveCompactDisplay(next);
  }, []);
  // Shared operational (snapshot) date: defaults to today's UTC date on
  // first visit, persists across refresh, validates stored values.
  const [operationalDate, setOperationalDateState] = useState(loadOperationalDate);
  const setOperationalDate = useCallback((next: string) => {
    setOperationalDateState(next);
    saveOperationalDate(next);
  }, []);
  const [toast, setToast] = useState("");
  const [welcomeOpen, setWelcomeOpen] = useState(false);

  const isCrewOps = location.pathname === routes.crewOps;
  const startBlankAnalysis = useCallback(() => {
    navigate(routes.crewOps);
    setActiveId(0);
    setFocusToken(value => value + 1);
  }, [navigate]);

  /** Single frontend execution path for typed and guided operational queries. */
  const runQuery = useCallback(async (question: string): Promise<boolean> => {
    const normalized = question.trim();
    if (!normalized || submittingRef.current) return false;
    submittingRef.current = true;
    setSubmitting(true);
    const id = ++messageId.current;
    // The result belongs to the date selected at submit time.
    const submittedDate = operationalDate;
    setMessages(current => [...current, { id, query: normalized, operationalDate: submittedDate, state: "loading" }]);
    setActiveId(id);
    navigate(routes.crewOps);
    try {
      const scenario = await queryAgent(normalized, { operationalDate: submittedDate });
      setMessages(current => current.map(message => message.id === id ? { ...message, scenario, state: undefined } : message));
      return true;
    } catch (error) {
      const presentation = errorPresentation(error);
      setMessages(current => current.map(message => message.id === id ? { ...message, state: presentation.state, errorTitle: presentation.title, error: presentation.message } : message));
      return false;
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
      setFocusToken(value => value + 1);
    }
  }, [navigate, operationalDate]);
  const runScenario = useCallback((id: ScenarioId) => {
    const guided = getLiveScenarios(operationalDate).find(item => item.id === id);
    if (!guided) {
      startBlankAnalysis();
      setToast("The duty-limit watchlist is informational. Choose a supported disruption analysis.");
      return;
    }
    void runQuery(guided.query);
  }, [operationalDate, runQuery, startBlankAnalysis]);
  const reopenAnalysis = useCallback((id: number) => {
    const message = messages.find(item => item.id === id);
    if (message?.operationalDate) setOperationalDate(message.operationalDate);
    setActiveId(id);
    navigate(routes.crewOps);
  }, [messages, navigate, setOperationalDate]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        startBlankAnalysis();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [startBlankAnalysis]);
  useEffect(() => {
    const workspaceStable = isCrewOps && !submitting && !architecture && !evidence && !helpOpen;
    if (!workspaceStable || !shouldShowOnboardingWelcome()) return;
    const timer = window.setTimeout(() => setWelcomeOpen(true), 0);
    return () => window.clearTimeout(timer);
  }, [architecture, evidence, helpOpen, isCrewOps, submitting]);

  const launchTour = () => {
    if (submitting || architecture || evidence || helpOpen) return;
    setWelcomeOpen(false);
    requestAnimationFrame(() => startCrewOpsTour());
  };
  const skipWelcome = () => {
    markOnboardingSkipped();
    setWelcomeOpen(false);
  };

  const activeScenario = (messages.find(message => message.id === activeId) ?? messages.at(-1))?.scenario;
  const session = useMemo<SessionValue>(() => ({
    operationalDate,
    setOperationalDate,
    messages,
    activeId,
    setActiveId,
    activeScenario,
    runQuery,
    runScenario,
    startBlankAnalysis,
    reopenAnalysis,
    submitting,
    focusToken,
    compact,
    setCompact,
    openEvidence: (option, scenario) => setEvidence({ option, scenario }),
    openArchitecture: () => setArchitecture(true),
  }), [activeId, activeScenario, compact, focusToken, messages, operationalDate, reopenAnalysis, runQuery, runScenario, setCompact, setOperationalDate, startBlankAnalysis, submitting]);

  return (
    <SessionContext.Provider value={session}>
    <div className={`app-shell ${compact ? "compact" : ""}`}>
      <Sidebar onHelp={() => setHelpOpen(true)} />
      <div className="shell-content">
        <TopBar compact={compact} setCompact={setCompact} onScenario={runScenario} operationalDate={operationalDate} onOperationalDateChange={setOperationalDate} />
        <div className="public-workspace-bar" data-tour="agent-principle">
          <Link className="text-link" to={routes.overview}><ChevronLeft size={14} /> Project overview</Link>
          <span>{product.principle}</span>
          <button className="text-link" onClick={() => setArchitecture(true)}>Architecture <GitBranch size={14} /></button>
        </div>
        <div className="workspace-nav">
          <nav aria-label="Workspaces">{tabs.map(tab => <NavLink key={tab.name} to={tab.to} end className={({ isActive }) => (isActive ? "active" : "")}><tab.icon size={14} />{tab.name}{tab.live && <span className="new-tag">LIVE</span>}</NavLink>)}</nav>
          <div className="workspace-context"><span className="live-dot" /> BLR OPERATIONS <span className="context-divider" /><Clock3 size={12} /> UTC</div>
        </div>
        {isCrewOps ? (
          <div className="date-toolbar crewops-workspace-bar" data-tour="workspace">
            <div className="crewops-workspace-title">
              <strong>Crew recovery desk</strong>
              <span><i className="live-dot" /> LIVE OPERATIONS WORKSPACE</span>
            </div>
            <div className="crewops-workspace-actions">
              <button className="text-link" disabled={submitting} onClick={launchTour}>How this works</button>
              <Link className="text-link" to={routes.network}><GitBranch size={14} /> Network view <ArrowRight size={13} /></Link>
            </div>
          </div>
        ) : (
          <div className="date-toolbar">
            <div className="inline"><CalendarDays size={14} /><span className="selected-date">{formatShortDate(operationalDate)}</span></div>
            <div className="date-note"><span>Operational week</span><strong>{formatPeriodRange(operationalDate)}</strong><Badge tone="muted">SYNTHETIC SNAPSHOT</Badge></div>
          </div>
        )}
        <div className="workspace-content">
          <Outlet />
        </div>
        <footer className="status-bar"><span><span className="live-dot" /> Analysis service ready</span><span>{product.name.toUpperCase()} <i /> {formatSnapshotLabel(operationalDate)} <i /> SYNTHETIC OPERATIONAL DATASET</span></footer>
      </div>
      {evidence && <EvidenceDrawer {...evidence} onClose={() => setEvidence(undefined)} />}
      {architecture && <Architecture onClose={() => setArchitecture(false)} />}
      {helpOpen && <Modal title={`Welcome to ${product.name}`} subtitle={`${product.name} · Crew Operations`} onClose={() => setHelpOpen(false)}>
        <div className="modal-body">
          <p>Review flight coverage on the dashboard, explore the timeline, or open CrewOps AI to examine a disruption.</p><div className="help-steps"><span><LayoutDashboard size={17} /> Review the operational snapshot</span><span><Sparkles size={17} /> Choose one of five live analyses</span><span><ShieldCheck size={17} /> Inspect legal recovery and evidence</span></div><button className="button primary" onClick={() => { setHelpOpen(false); runScenario("sick"); }}>Analyze a sick-crew disruption <ArrowRight size={14} /></button>
        </div>
      </Modal>}
      {toast && <div className="toast" role="status"><ShieldCheck size={16} />{toast}<button className="icon-button" aria-label="Dismiss notification" onClick={() => setToast("")}><X size={13} /></button></div>}
      <CrewOpsWelcome open={welcomeOpen} onTakeTour={launchTour} onExplore={skipWelcome} />
    </div>
    </SessionContext.Provider>
  );
}
