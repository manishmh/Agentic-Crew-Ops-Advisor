import { useNavigate } from "react-router";
import { CrewOpsWorkspace } from "../../components/crewops/CrewOpsWorkspace";
import { Dashboard } from "../../components/dashboard/Dashboard";
import { DayBrief } from "../../components/daybrief/DayBrief";
import { Timeline } from "../../components/timeline/Timeline";
import { useSession, routes } from "../session";

export function DashboardPage() {
  const { operationalDate, runScenario } = useSession();
  const navigate = useNavigate();
  return <Dashboard onScenario={runScenario} onTimeline={() => navigate(routes.timeline)} onNetwork={() => navigate(routes.network)} operationalDate={operationalDate} />;
}

export function TimelinePage() {
  const { operationalDate, runScenario } = useSession();
  const navigate = useNavigate();
  return <Timeline onScenario={runScenario} onNetwork={() => navigate(routes.network)} operationalDate={operationalDate} />;
}

export function DayBriefPage() {
  const { operationalDate, runScenario } = useSession();
  return <DayBrief onScenario={runScenario} operationalDate={operationalDate} />;
}

export function CrewOpsPage() {
  const session = useSession();
  return (
    <CrewOpsWorkspace
      messages={session.messages}
      activeId={session.activeId}
      setActiveId={session.setActiveId}
      onEvidence={session.openEvidence}
      onRunQuery={session.runQuery}
      onNewBlank={session.startBlankAnalysis}
      submitting={session.submitting}
      focusToken={session.focusToken}
      operationalDate={session.operationalDate}
      onOperationalDateChange={session.setOperationalDate}
    />
  );
}
