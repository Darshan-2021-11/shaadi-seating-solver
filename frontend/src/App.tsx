import { API_MODE } from "./api";
import ActivityPanel from "./components/ActivityPanel";
import CreatePage from "./pages/CreatePage";
import EventPage from "./pages/EventPage";
import { useHashRoute } from "./lib/router";

export default function App() {
  const route = useHashRoute();
  return (
    <div className="app">
      <header className="app-header">
        <div className="wrap">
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
        {route.page === "event" ? <EventPage key={route.eventId} eventId={route.eventId} /> : <CreatePage />}
        <ActivityPanel />
      </main>
    </div>
  );
}
