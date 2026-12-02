import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { Architecture, ProjectOverview } from "../../components/ProjectOverview";
import { routes } from "../session";

/** Portfolio landing at `/`. Entering the app navigates to CrewOps AI blank. */
export function OverviewPage() {
  const navigate = useNavigate();
  const [architecture, setArchitecture] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        navigate(routes.crewOps);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);
  return (
    <>
      <ProjectOverview onOpen={() => navigate(routes.crewOps)} onArchitecture={() => setArchitecture(true)} />
      {architecture && <Architecture onClose={() => setArchitecture(false)} />}
    </>
  );
}
