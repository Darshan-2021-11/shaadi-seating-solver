import CreatePage from "./pages/CreatePage";
import EventPage from "./pages/EventPage";
import EventsPage from "./pages/EventsPage";
import ViewPage from "./pages/ViewPage";
import Shell from "./components/Shell";
import { useHashRoute } from "./lib/router";

export default function App() {
  const route = useHashRoute();
  if (route.page === "view") return <ViewPage key={route.eventId + route.token} eventId={route.eventId} token={route.token} />;
  if (route.page === "event") return <EventPage key={route.eventId} eventId={route.eventId} section={route.section} />;
  return <Shell>{route.page === "events" ? <EventsPage /> : <CreatePage key={route.page === "create" && route.demo ? "demo" : "new"} demo={route.page === "create" && route.demo === true} />}</Shell>;
}
