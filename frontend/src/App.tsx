import { API_MODE } from "./api";
import Icon from "./components/icons";
import ActivityPanel from "./components/ActivityPanel";
import CreatePage from "./pages/CreatePage";
import EventPage from "./pages/EventPage";
import EventsPage from "./pages/EventsPage";
import { setDemoMode, useDemoMode } from "./lib/demoMode";
import { useHashRoute } from "./lib/router";

export default function App() {
  const route = useHashRoute();
  const demo = useDemoMode();
  return (
    <div className="app">
      <header className="app-header">
        <div className="wrap">
          <nav className="app-nav" aria-label="Main">
            <a href="#/events" className="nav-events">
              <Icon name="calendar" /> Events
            </a>
            <a href="#/new" className="nav-new">
              <Icon name="plus" /> New event
            </a>
            {demo && <span className="demo-badge">Demo mode</span>}
          </nav>
          <h1>
            <a href="#/">Shaadi Seating Solver</a>
          </h1>
          <p className="tagline">Seat every guest. Keep elders warm. Keep feuding uncles apart.</p>
        </div>
      </header>
      {API_MODE === "fake" && <div className="banner banner-fake">FAKE API: local development only</div>}
      {API_MODE === "unconfigured" && (
        <div className="banner banner-unconfigured">API not configured: set VITE_API_BASE_URL</div>
      )}
      <main className="wrap">
        {route.page === "event" ? (
          <EventPage key={route.eventId} eventId={route.eventId} />
        ) : route.page === "events" ? (
          <EventsPage />
        ) : (
          <CreatePage />
        )}
        {demo && <ActivityPanel />}
      </main>
      <footer className="app-footer wrap">
        <label className="demo-toggle">
          <input type="checkbox" checked={demo} onChange={(e) => setDemoMode(e.target.checked)} />
          Show how it works (for judges)
        </label>
      </footer>
    </div>
  );
}
