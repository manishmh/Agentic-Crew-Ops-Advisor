import { Settings2 } from "lucide-react";
import { Badge, PanelTitle } from "../../components/ui";
import { formatLongDate, formatPeriodRange, formatSnapshotLabel } from "../../data/operationalDate";
import { product } from "../../data/project";
import { useSession } from "../session";

/**
 * Workspace settings. Display density is a working local preference;
 * operational context is read-only here and controlled globally.
 */
export function SettingsPage() {
  const { compact, setCompact, operationalDate } = useSession();
  return (
    <div className="workspace-scroll">
      <div className="workspace-heading">
        <div>
          <div className="eyebrow">
            <span className="live-dot" /> WORKSPACE CONFIGURATION
          </div>
          <h1>Settings</h1>
          <p>
            Display and operational context <span className="separator">/</span> Stored on this device only
          </p>
        </div>
        <Badge tone="blue">LOCAL SETTINGS</Badge>
      </div>
      <div className="profile-grid">
        <section className="panel">
          <PanelTitle title="Display" eyebrow="APPEARANCE">
            <Settings2 size={16} />
          </PanelTitle>
          <div className="panel-body">
          <div className="settings-row"><div><strong>Compact display</strong><p>Reduce table row spacing for a denser workspace.</p></div><button role="switch" aria-checked={compact} aria-label="Compact display" className={`switch ${compact ? "on" : ""}`} onClick={() => setCompact(!compact)}><span /></button></div>
          <div className="settings-row"><span>Time convention</span><Badge tone="blue">UTC</Badge></div>
          <p className="muted">All operational times render in UTC. Display density persists on this device across refresh.</p>
          </div>
        </section>
        <section className="panel">
          <PanelTitle title="Operational context" eyebrow="SHARED SELECTION">
            <Badge tone="muted">SYNTHETIC SNAPSHOT</Badge>
          </PanelTitle>
          <div className="panel-body">
          <div className="settings-row"><span>Selected snapshot date</span><strong className="mono">{operationalDate}</strong></div>
          <div className="settings-row"><span>Snapshot</span><strong>{formatSnapshotLabel(operationalDate)}</strong></div>
          <div className="settings-row"><span>Operational week</span><strong>{formatPeriodRange(operationalDate)}</strong></div>
          <p className="muted">Use the date selector in the header to change the shared operational date. Every analysis is computed against the selected synthetic snapshot for {formatLongDate(operationalDate)}.</p>
          </div>
        </section>
      </div>
      <section className="panel">
        <PanelTitle title="Data and disclosures" eyebrow="SYNTHETIC DATASET">
          <Badge tone="warning">SYNTHETIC DATASET</Badge>
        </PanelTitle>
        <div className="panel-body">
        <p>Operational analyses use the backend API against a synthetic dataset rebased onto the selected date. No airline systems are connected, no real crew records are used, and {product.name} takes no operational action — it recommends recovery options for a human controller to review.</p>
        </div>
      </section>
    </div>
  );
}
