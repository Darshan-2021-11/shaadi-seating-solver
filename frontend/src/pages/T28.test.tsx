import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dismissNotice, REMOVED_ONE } from "../lib/notice";
import { addStoredEvent, getToken, listEvents, setToken } from "../lib/storage";
import CreatePage, { DEMO_EVENT_NAME } from "./CreatePage";
import EventPage from "./EventPage";
import EventsPage from "./EventsPage";
import Shell from "../components/Shell";
import App from "../App";

const { getEvent } = vi.hoisted(() => ({ getEvent: vi.fn() }));
vi.mock("../api", async () => {
  const { ApiError: AE } = await import("../api/client");
  return { api: { getEvent, createEvent: vi.fn() }, ApiError: AE, API_MODE: "http" };
});
import { ApiError } from "../api/client";

const notFound = () => new ApiError("NOT_FOUND", "Event not found", 404);
const network = () => new ApiError("NETWORK", "Could not reach the API", 0);

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = "";
  getEvent.mockReset();
  dismissNotice();
});
afterEach(() => cleanup());

function seed(id: string, name: string) {
  addStoredEvent({ eventId: id, name, createdAt: "2026-12-19T10:00:00Z" });
  setToken(id, "tok-" + id);
}

describe("T28 stale event on open", () => {
  it("removes the event and its token, shows the notice and redirects to #/events on 404", async () => {
    seed("gone", "Old wedding");
    getEvent.mockRejectedValue(notFound());
    render(<EventPage eventId="gone" />);
    await waitFor(() => expect(listEvents()).toHaveLength(0));
    expect(getToken("gone")).toBeNull();
    expect(window.location.hash).toBe("#/events");
    render(<Shell>x</Shell>);
    expect(screen.getByTestId("notice")).toHaveTextContent(REMOVED_ONE);
  });

  it("also removes when a stored token no longer matches (401)", async () => {
    seed("gone", "Old wedding");
    getEvent.mockRejectedValue(new ApiError("UNAUTHORIZED", "bad token", 401));
    render(<EventPage eventId="gone" />);
    await waitFor(() => expect(listEvents()).toHaveLength(0));
  });

  it("keeps the event and offers a retry on a network error", async () => {
    seed("ev1", "Mehta wedding");
    getEvent.mockRejectedValueOnce(network());
    render(<EventPage eventId="ev1" />);
    expect(await screen.findByText(/Couldn't reach the server/)).toBeInTheDocument();
    expect(listEvents()).toHaveLength(1);
    expect(getToken("ev1")).toBe("tok-ev1");
    getEvent.mockRejectedValueOnce(network());
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(getEvent).toHaveBeenCalledTimes(2));
  });
});

describe("T28 events page pruning", () => {
  it("drops 404 events with one aggregated notice and keeps the live one", async () => {
    seed("a", "Alpha");
    seed("b", "Bravo");
    seed("c", "Charlie");
    getEvent.mockImplementation((id: string) =>
      id === "c" ? Promise.resolve({ guests: [], latestSolve: null }) : Promise.reject(notFound()),
    );
    render(
      <Shell>
        <EventsPage />
      </Shell>,
    );
    await waitFor(() => expect(listEvents().map((e) => e.eventId)).toEqual(["c"]));
    expect(screen.getByTestId("notice")).toHaveTextContent("2 old events were removed");
    expect(screen.getAllByTestId("event-card")).toHaveLength(1);
    expect(screen.getAllByTestId("shell-event")).toHaveLength(1);
  });

  it("does not remove anything on network errors and shows retry", async () => {
    seed("a", "Alpha");
    seed("b", "Bravo");
    getEvent.mockRejectedValue(network());
    render(<EventsPage />);
    expect(await screen.findAllByRole("button", { name: "retry" })).toHaveLength(2);
    expect(listEvents()).toHaveLength(2);
    expect(screen.queryByTestId("notice")).toBeNull();
  });
});

describe("T28 empty state", () => {
  it("renders the empty page with both buttons and a sidebar holding only New event", () => {
    render(
      <Shell>
        <EventsPage />
      </Shell>,
    );
    expect(screen.getByTestId("events-empty")).toBeInTheDocument();
    expect(screen.getByText("No events yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create your first event" })).toHaveAttribute("href", "#/new");
    fireEvent.click(screen.getByRole("button", { name: "Try the demo wedding" }));
    expect(window.location.hash).toBe("#/new?demo=1");
    expect(screen.queryByLabelText("Switch event")).toBeNull();
    expect(screen.queryByTestId("shell-events")).toBeNull();
    expect(within(screen.getByRole("navigation", { name: "Events" })).getAllByRole("link").map((a) => a.textContent?.trim())).toEqual(["New event"]);
  });

  it("shows the empty page on the landing route when the index is empty", async () => {
    window.location.hash = "#/";
    render(<App />);
    expect(await screen.findByTestId("events-empty")).toBeInTheDocument();
    await act(async () => {});
  });
});

describe("T28 create page name", () => {
  it("has an empty name with a placeholder by default and a disabled submit", () => {
    render(<CreatePage />);
    const name = screen.getByLabelText("Event name") as HTMLInputElement;
    expect(name.value).toBe("");
    expect(name.placeholder).toBe("e.g. Sharma-Verma Wedding");
    expect(screen.getByRole("button", { name: "Create event" })).toBeDisabled();
  });

  it("is prefilled only through the demo path", () => {
    render(<CreatePage demo />);
    expect((screen.getByLabelText("Event name") as HTMLInputElement).value).toBe(DEMO_EVENT_NAME);
  });

  it("the #/new?demo=1 route prefills and #/new does not", async () => {
    window.location.hash = "#/new?demo=1";
    const { unmount } = render(<App />);
    expect(((await screen.findByLabelText("Event name")) as HTMLInputElement).value).toBe("Sharma-Verma Wedding (demo)");
    unmount();
    window.location.hash = "#/new";
    render(<App />);
    expect(((await screen.findByLabelText("Event name")) as HTMLInputElement).value).toBe("");
  });
});
