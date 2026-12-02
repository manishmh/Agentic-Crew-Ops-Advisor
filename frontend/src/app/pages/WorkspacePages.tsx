import { Link } from "react-router";
import { ArrowRight, CalendarDays, GitBranch, Inbox } from "lucide-react";
import { Network } from "../../components/layout/Network";
import { ReviewQueue } from "../../components/timeline/ReviewQueue";
import { Badge, PanelTitle } from "../../components/ui";
import { useSession, routes } from "../session";

/** Full-page review queue reusing the operational ReviewQueue panel. */
export function ReviewQueuePage() {
  const { operationalDate, runScenario } = useSession();
  return (
    <div className="workspace-scroll">
      <div className="workspace-heading">
        <div>
          <div className="eyebrow">
            <span className="live-dot" /> EXCEPTION MANAGEMENT
          </div>
          <h1>Review queue</h1>
          <p>
            Uncrewed duties awaiting controller review <span className="separator">/</span> Synthetic snapshot
          </p>
        </div>
        <button className="button primary" onClick={() => runScenario("sick")}>
          Analyze a sick call
          <ArrowRight size={14} />
        </button>
      </div>
      <div className="queue-page">
        <ReviewQueue onScenario={runScenario} operationalDate={operationalDate} />
      </div>
    </div>
  );
}

/** Full-page operational network reusing the schematic Network diagram. */
export function NetworkPage() {
  const { activeScenario, runScenario } = useSession();
  return (
    <div className="workspace-scroll">
      <div className="workspace-heading">
        <div>
          <div className="eyebrow">
            <span className="live-dot" /> NETWORK OPERATIONS
          </div>
          <h1>Operational network</h1>
          <p>
            8 stations · BLR hub <span className="separator">/</span> Schematic view
          </p>
        </div>
        <Badge tone="blue">SCHEMATIC</Badge>
      </div>
      <section className="panel network-page">
        <PanelTitle title="Hub and spoke" eyebrow="BLR HUB">
          <GitBranch size={16} />
        </PanelTitle>
        <div className="panel-body">
        <Network closed={activeScenario?.id === "closure"} onClosure={() => runScenario("closure")} />
        </div>
      </section>
    </div>
  );
}

/** Useful fallback for unknown routes inside the application layout. */
export function NotFoundPage() {
  return (
    <div className="workspace-scroll">
      <div className="no-snapshot">
        <CalendarDays size={32} />
        <h1>Page not found</h1>
        <p>That address does not match a CrewOps workspace. Return to an operational page.</p>
        <Link className="button primary" to={routes.dashboard}>
          <Inbox size={14} /> Open dashboard <ArrowRight size={14} />
        </Link>
      </div>
    </div>
  );
}
