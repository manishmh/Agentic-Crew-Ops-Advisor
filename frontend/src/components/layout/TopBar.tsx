import { useState } from "react";
import { Plane, Bell, X, ChevronRight, Monitor } from "lucide-react";
import { Link } from "react-router";
import { reviewItems } from "../../data/mocks";
import { addDays, formatDayMonth } from "../../data/operationalDate";
import { routes } from "../../app/session";
import type { ScenarioId } from "../../types/operations";
import { Badge } from "../ui";
import { OperationalDateSelector } from "./OperationalDateSelector";
export function TopBar({
  compact,
  setCompact,
  onScenario,
  operationalDate,
  onOperationalDateChange,
}: {
  compact: boolean;
  setCompact: (compact: boolean) => void;
  onScenario: (id: ScenarioId) => void;
  operationalDate: string;
  onOperationalDateChange: (date: string) => void;
}) {
  const [notifications, setNotifications] = useState(false);
  return (
    <header className="global-header">
      <Link
        className="brand"
        to={routes.dashboard}
        aria-label="home"
      >
        <Plane size={25} />
        <span>
          <span className="brand-cortex">CrewOps Recovery Copilot</span>
        </span>
      </Link>
      <div className="product-divider" />
      <span className="product-name">CREW OPERATIONS</span>
      <Badge tone="blue">ADVISOR</Badge>
      <div className="header-right">
        <OperationalDateSelector value={operationalDate} onChange={onOperationalDateChange} />
        <div className="data-health">
          <span className="live-dot" />
          <span>Operational data loaded</span>
          <small>Synthetic snapshot</small>
        </div>
        <div className="notifications-wrap">
          <button
            className={`icon-button notification-button ${notifications ? "selected" : ""}`}
            aria-label="Notifications"
            aria-expanded={notifications}
            onClick={() => setNotifications(!notifications)}
          >
            <Bell size={17} />
            <i />
          </button>
          {notifications && (
            <div className="notification-popover">
              <div className="spread">
                <strong>Operational notifications</strong>
                <button
                  className="icon-button"
                  aria-label="Close notifications"
                  onClick={() => setNotifications(false)}
                >
                  <X size={13} />
                </button>
              </div>
              {reviewItems.map((item) => (
                <button
                  key={item.flight}
                  onClick={() => {
                    setNotifications(false);
                    onScenario(item.scenario);
                  }}
                >
                  <span className="dot warning" />
                  <span>
                    <strong>
                      {item.flight} · {item.role}
                    </strong>
                    <small>{formatDayMonth(addDays(operationalDate, item.dayOffset))} · Awaiting review</small>
                  </span>
                  <ChevronRight size={13} />
                </button>
              ))}
            </div>
          )}
        </div>
        <label className="language-select">
          <span className="sr-only">Language</span>
          <select aria-label="Language" disabled title="English interface">
            <option>EN</option>
          </select>
        </label>
        <button
          className="icon-button"
          title="Toggle compact display"
          aria-label="Toggle compact display"
          aria-pressed={compact}
          onClick={() => setCompact(!compact)}
        >
          <Monitor size={16} />
        </button>
        <Link
          className="top-avatar"
          aria-label="Open operator profile"
          title="Operator profile"
          to={routes.profile}
        >
          AK
        </Link>
      </div>
    </header>
  );
}
