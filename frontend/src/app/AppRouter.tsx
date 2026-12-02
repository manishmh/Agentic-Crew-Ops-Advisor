import { BrowserRouter, Route, Routes } from "react-router";
import { AppShell } from "./AppShell";
import { NotFoundPage, NetworkPage, ReviewQueuePage } from "./pages/WorkspacePages";
import { CrewOpsPage, DashboardPage, DayBriefPage, TimelinePage } from "./pages/OperationsPages";
import { OverviewPage } from "./pages/OverviewPage";
import { ProfilePage } from "./pages/ProfilePage";
import { SettingsPage } from "./pages/SettingsPage";
import { routes } from "./session";

/** Route table. Rendered inside BrowserRouter by default, or inside a
 * MemoryRouter in tests. Query parameters and hashes never affect matching:
 * every route matches on pathname only. */
export function AppRoutes() {
  return (
    <Routes>
      <Route index element={<OverviewPage />} />
      <Route element={<AppShell />}>
        <Route path={routes.dashboard.slice(1)} element={<DashboardPage />} />
        <Route path={routes.timeline.slice(1)} element={<TimelinePage />} />
        <Route path={routes.dayBrief.slice(1)} element={<DayBriefPage />} />
        <Route path={routes.crewOps.slice(1)} element={<CrewOpsPage />} />
        <Route path={routes.reviewQueue.slice(1)} element={<ReviewQueuePage />} />
        <Route path={routes.network.slice(1)} element={<NetworkPage />} />
        <Route path={routes.profile.slice(1)} element={<ProfilePage />} />
        <Route path={routes.settings.slice(1)} element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
