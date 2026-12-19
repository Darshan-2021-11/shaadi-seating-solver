import CreatePage from "./pages/CreatePage";
import EventPage from "./pages/EventPage";
import EventsPage from "./pages/EventsPage";
import Shell from "./components/Shell";
import { useHashRoute } from "./lib/router";

export default function App() {
  const route = useHashRoute();
  if (route.page === "event") return <EventPage key={route.eventId} eventId={route.eventId} section={route.section} />;
  return <Shell>{route.page === "events" ? <EventsPage /> : <CreatePage />}</Shell>;
}
