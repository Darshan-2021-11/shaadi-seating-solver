import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addStoredEvent, listEvents, setToken } from "../lib/storage";
import EventsPage from "./EventsPage";

const { getEvent, deleteEvent } = vi.hoisted(() => ({ getEvent: vi.fn(), deleteEvent: vi.fn() }));
vi.mock("../api", async () => {
  const { ApiError: AE } = await import("../api/client");
  return { api: { getEvent, deleteEvent }, ApiError: AE };
});

beforeEach(() => {
  window.localStorage.clear();
  getEvent.mockReset();
  deleteEvent.mockReset();
  vi.spyOn(window, "confirm").mockReturnValue(true);
  addStoredEvent({ eventId: "ev1", name: "Mehta wedding", createdAt: "2026-12-19T10:00:00Z" });
  addStoredEvent({ eventId: "ev2", name: "Rao reception", createdAt: "2026-12-19T11:00:00Z" });
  setToken("ev1", "t1");
  setToken("ev2", "t2");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("EventsPage", () => {
  it("lists read-only example events for every visitor, even with no events of their own", () => {
    window.localStorage.clear();
    render(<EventsPage />);
    expect(screen.getByTestId("events-empty")).toBeInTheDocument();
    const cards = screen.getAllByTestId("sample-card");
    expect(cards.length).toBeGreaterThanOrEqual(4);
    for (const link of screen.getAllByRole("link", { name: "View plan" })) {
      expect(link.getAttribute("href")).toMatch(/^#\/v\/[^?]+\?t=.+/);
    }
  });

  it("shows a card per event with lazy details and unavailable on failure", async () => {
    getEvent.mockImplementation((id: string) =>
      id === "ev1"
        ? Promise.resolve({ guests: [{}, {}, {}], latestSolve: { status: "DONE" } })
        : Promise.reject(new Error("boom")),
    );
    render(<EventsPage />);
    expect(screen.getAllByTestId("event-card")).toHaveLength(2);
    await waitFor(() => expect(screen.getByText("3 guests · Seated")).toBeInTheDocument());
    expect(screen.getByText(/unavailable/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /New event/ })).toHaveAttribute("href", "#/new");
    expect(screen.getAllByRole("link", { name: "Open" })[0]).toHaveAttribute("href", "#/e/ev2");
  });

  it("deletes after confirm", async () => {
    getEvent.mockResolvedValue({ guests: [], latestSolve: null });
    deleteEvent.mockResolvedValue(undefined);
    render(<EventsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Delete Mehta wedding" }));
    await waitFor(() => expect(screen.queryByText("Mehta wedding")).toBeNull());
    expect(deleteEvent).toHaveBeenCalledWith("ev1", "t1");
    expect(listEvents().map((e) => e.eventId)).toEqual(["ev2"]);
  });
});
