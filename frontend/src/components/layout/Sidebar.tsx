import { useState } from "react";
import {
  LayoutDashboard,
  Plane,
  GitBranch,
  Sparkles,
  Menu,
  CircleHelp,
  Settings,
  ListChecks,
  Network as NetworkIcon,
} from "lucide-react";
import { NavLink } from "react-router";
import { routes } from "../../app/session";

const rail = [
  { label: "Dashboard", icon: LayoutDashboard, to: routes.dashboard },
  { label: "Operations", icon: Plane, to: routes.timeline },
  { label: "Recovery / Exceptions", icon: GitBranch, to: routes.dayBrief },
  { label: "CrewOps AI", icon: Sparkles, to: routes.crewOps },
  { label: "Review Queue", icon: ListChecks, to: routes.reviewQueue },
  { label: "Network", icon: NetworkIcon, to: routes.network },
];
export function Sidebar({
  onHelp,
}: {
  onHelp: () => void;
}) {
  const [expandedRail, setExpandedRail] = useState(false);
  return (
    <nav
      className={`nav-rail ${expandedRail ? "expanded" : ""}`}
      aria-label="Global navigation"
    >
      <button
        className="rail-menu"
        aria-label="Toggle navigation labels"
        aria-expanded={expandedRail}
        onClick={() => setExpandedRail(!expandedRail)}
      >
        <Menu size={20} />
      </button>
      <div className="rail-section">
        <span className="rail-section-label">WORKSPACE</span>
        {rail.map((item) => (
          <NavLink
            key={item.label}
            to={item.to}
            end
            title={item.label}
            aria-label={item.label}
            className={({ isActive }) => (isActive ? "active" : "")}
          >
            <item.icon size={19} />
            <span>{item.label}</span>
            {item.label === "Recovery / Exceptions" && (
              <i className="rail-alert" />
            )}
          </NavLink>
        ))}
      </div>
      <div className="rail-bottom">
        <button title="Help" aria-label="Help" onClick={onHelp}>
          <CircleHelp size={18} />
          <span>Help</span>
        </button>
        <NavLink
          to={routes.settings}
          end
          title="Settings"
          aria-label="Settings"
          className={({ isActive }) => (isActive ? "active" : "")}
        >
          <Settings size={18} />
          <span>Settings</span>
        </NavLink>
        <div className="rail-divider" />
        <NavLink
          to={routes.profile}
          end
          className="rail-avatar"
          aria-label="Operator profile"
          title="Operator profile"
        >
          AK
        </NavLink>
      </div>
    </nav>
  );
}
