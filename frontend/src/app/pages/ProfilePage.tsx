import { Link } from "react-router";
import {
  Activity,
  Building2,
  Clock3,
  FileCheck2,
  Fingerprint,
  Globe,
  GraduationCap,
  History,
  Monitor,
  Scale,
  Search,
  ShieldCheck,
  User,
  Users,
} from "lucide-react";
import { Badge, PanelTitle } from "../../components/ui";
import { formatLongDate } from "../../data/operationalDate";
import { useSession, routes } from "../session";

const responsibilities = [
  { icon: Users, title: "Crew disruption monitoring", detail: "Sick calls, delays, and station closures" },
  { icon: Scale, title: "Crew legality review", detail: "FDP, duty, flight-hour, and rest limits" },
  { icon: ShieldCheck, title: "Reserve availability review", detail: "On-call windows and base coverage" },
  { icon: FileCheck2, title: "Recovery-option evaluation", detail: "Ranked legal covers and cost comparison" },
  { icon: Activity, title: "Operational impact assessment", detail: "Affected pairings, flights, and crew" },
  { icon: Search, title: "Evidence and decision review", detail: "Rule results and session history" },
];

const training = [
  { name: "Crew-control procedures", status: "Current", tone: "success", valid: "Sample record · reviewed Jan 2026" },
  { name: "Fatigue, rest & FDP awareness", status: "Current", tone: "success", valid: "Sample record · reviewed Feb 2026" },
  { name: "Operational safety training", status: "Due soon", tone: "warning", valid: "Sample record · due Dec 2026" },
  { name: "Recurrent controller training", status: "Current", tone: "success", valid: "Sample record · reviewed Mar 2026" },
] as const;

function activityStatus(message: { state?: string; scenario?: { status: string } }): { label: string; tone: string } {
  if (message.state === "loading") return { label: "Running", tone: "blue" };
  if (message.state === "error" || message.state === "empty") return { label: "Needs attention", tone: "danger" };
  if (message.scenario) return { label: message.scenario.status, tone: "success" };
  return { label: "Blank analysis", tone: "muted" };
}

/**
 * Crew Operations Controller profile. Identity, access, and training are
 * clearly labelled synthetic demo data; the operational date, display
 * preference, and recent activity come from the live session.
 */
export function ProfilePage() {
  const { compact, setCompact, messages, operationalDate, reopenAnalysis } = useSession();
  const analyses = [...messages].reverse();
  return (
    <div className="workspace-scroll">
      <div className="workspace-heading">
        <div>
          <div className="eyebrow">
            <span className="live-dot" /> OPERATIONS PERSONNEL
          </div>
          <h1>Controller profile</h1>
          <p>
            Assignment, access, and recent activity <span className="separator">/</span> Synthetic demo profile
          </p>
        </div>
        <Badge tone="warning">SYNTHETIC DEMO PROFILE</Badge>
      </div>

      <div className="profile-grid">
        <section className="panel">
          <PanelTitle title="Identity and assignment" eyebrow="CONTROLLER">
            <span className="inline"><span className="live-dot" /> Active session</span>
          </PanelTitle>
          <div className="panel-body">
          <div className="profile-identity">
            <span className="profile-avatar">AK</span>
            <div>
              <h3>A. Kumar</h3>
              <p>Crew Operations Controller · Bengaluru</p>
            </div>
          </div>
          <dl className="profile-facts">
            <div><dt><Fingerprint size={13} /> Operator ID</dt><dd className="mono">OCC-2407</dd></div>
            <div><dt><User size={13} /> Role</dt><dd>Crew Operations Controller</dd></div>
            <div><dt><Building2 size={13} /> Base / desk</dt><dd>BLR OCC · Crew Control Desk 2</dd></div>
            <div><dt><Clock3 size={13} /> Shift</dt><dd>06:00–14:00 UTC</dd></div>
            <div><dt><Globe size={13} /> Time display</dt><dd>UTC</dd></div>
          </dl>
          <p className="muted">Demo identity for this portfolio workspace. Not a real airline employee record.</p>
          </div>
        </section>

        <section className="panel">
          <PanelTitle title="Responsibilities and access" eyebrow="DEMO ACCESS">
            <Badge tone="blue">PORTFOLIO OPERATOR</Badge>
          </PanelTitle>
          <div className="panel-body">
          <ul className="profile-list">
            {responsibilities.map((item) => (
              <li key={item.title}>
                <item.icon size={16} />
                <div><strong>{item.title}</strong><small>{item.detail}</small></div>
              </li>
            ))}
          </ul>
          <p className="muted">Access labels are demo configuration. This workspace has no login system and permissions are not enforced.</p>
          </div>
        </section>

        <section className="panel">
          <PanelTitle title="Training and qualifications" eyebrow="ILLUSTRATIVE RECORDS">
            <GraduationCap size={16} />
          </PanelTitle>
          <div className="panel-body">
          <ul className="profile-list">
            {training.map((item) => (
              <li key={item.name}>
                <div><strong>{item.name}</strong><small>{item.valid}</small></div>
                <Badge tone={item.tone}>{item.status}</Badge>
              </li>
            ))}
          </ul>
          <p className="muted">Illustrative synthetic records. This application does not certify operator competence.</p>
          </div>
        </section>

        <section className="panel">
          <PanelTitle title="Preferences" eyebrow="THIS DEVICE ONLY">
            <Monitor size={16} />
          </PanelTitle>
          <div className="panel-body">
          <div className="settings-row"><div><strong>Compact display</strong><p>Reduce table row spacing for a denser workspace.</p></div><button role="switch" aria-checked={compact} aria-label="Compact display" className={`switch ${compact ? "on" : ""}`} onClick={() => setCompact(!compact)}><span /></button></div>
          <div className="settings-row"><span>Selected operational date</span><strong className="mono">{operationalDate}</strong></div>
          <div className="settings-row"><span>Time convention</span><Badge tone="blue">UTC</Badge></div>
          <p className="muted">The operational date is controlled by the global selector and shared across pages. Display density is stored locally on this device only.</p>
          <Link className="text-link" to={routes.settings}>Open workspace settings</Link>
          </div>
        </section>
      </div>

      <section className="panel">
        <PanelTitle title="Recent operational activity" eyebrow="THIS SESSION">
          <span className="inline"><History size={14} /> {analyses.length} {analyses.length === 1 ? "analysis" : "analyses"}</span>
        </PanelTitle>
        <div className="panel-body">
        {analyses.length === 0 ? (
          <div className="profile-empty">
            <History size={20} />
            <div>
              <strong>No analyses yet this session</strong>
              <p>Run a disruption analysis in CrewOps AI and it will appear here with its operational date.</p>
            </div>
            <Link className="button primary" to={routes.crewOps}>Open CrewOps AI</Link>
          </div>
        ) : (
          <ul className="profile-activity">
            {analyses.map((message) => {
              const status = activityStatus(message);
              return (
                <li key={message.id}>
                  <div>
                    <strong>{message.query}</strong>
                    <small>{message.scenario ? `${message.scenario.label} · ` : ""}Snapshot {message.operationalDate ? formatLongDate(message.operationalDate) : "—"}</small>
                  </div>
                  <div className="priority-action">
                    <Badge tone={status.tone}>{status.label}</Badge>
                    <button className="text-link" onClick={() => reopenAnalysis(message.id)}>Reopen</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="muted">Reopening restores the analysis and its original operational-date context. History is in-session only and clears on refresh.</p>
        </div>
      </section>
    </div>
  );
}
