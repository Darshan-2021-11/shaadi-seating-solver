import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client";
import { addStoredEvent, listEvents, setToken } from "../lib/storage";
import MyEvents from "./MyEvents";

const { deleteEvent } = vi.hoisted(() => ({ deleteEvent: vi.fn() }));
vi.mock("../api", async () => {
  const { ApiError: AE } = await import("../api/client");
  return { api: { deleteEvent }, ApiError: AE };
});

function seed() {
  addStoredEvent({ eventId: "ev1", name: "Mehta wedding", createdAt: "2026-12-19T10:00:00Z" });
  addStoredEvent({ eventId: "ev2", name: "Rao reception", createdAt: "2026-12-19T11:00:00Z" });
  setToken("ev1", "tok1");
  setToken("ev2", "tok2");
}

beforeEach(() => {
  window.localStorage.clear();
  deleteEvent.mockReset();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("MyEvents", () => {
  it("renders nothing when there are no stored events", () => {
    render(<MyEvents />);
    expect(screen.queryByTestId("my-events")).toBeNull();
  });

  it("lists stored events with Open links", () => {
    seed();
    render(<MyEvents />);
    expect(screen.getAllByTestId("my-event-row")).toHaveLength(2);
    expect(screen.getByText("Mehta wedding")).toBeInTheDocument();
    expect(screen.getAllByText("Open")[0]).toHaveAttribute("href", "#/e/ev2");
  });

  it("delete calls the API with the token and removes the row", async () => {
    seed();
    deleteEvent.mockResolvedValue({ deleted: "ev1" });
    render(<MyEvents />);
    fireEvent.click(screen.getByLabelText("Delete Mehta wedding"));
    await waitFor(() => expect(screen.queryByText("Mehta wedding")).toBeNull());
    expect(deleteEvent).toHaveBeenCalledWith("ev1", "tok1");
    expect(listEvents().map((e) => e.eventId)).toEqual(["ev2"]);
    expect(window.localStorage.getItem("shaadi.token.ev1")).toBeNull();
  });

  it("does nothing when the confirmation is declined", () => {
    seed();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<MyEvents />);
    fireEvent.click(screen.getByLabelText("Delete Mehta wedding"));
    expect(deleteEvent).not.toHaveBeenCalled();
    expect(screen.getByText("Mehta wedding")).toBeInTheDocument();
  });

  it("a 404 removes the row locally", async () => {
    seed();
    deleteEvent.mockRejectedValue(new ApiError("NOT_FOUND", "Event not found", 404));
    render(<MyEvents />);
    fireEvent.click(screen.getByLabelText("Delete Rao reception"));
    await waitFor(() => expect(screen.queryByText("Rao reception")).toBeNull());
    expect(listEvents().map((e) => e.eventId)).toEqual(["ev1"]);
  });

  it("another error keeps the row and shows a message", async () => {
    seed();
    deleteEvent.mockRejectedValue(new ApiError("INTERNAL", "boom", 500));
    render(<MyEvents />);
    fireEvent.click(screen.getByLabelText("Delete Rao reception"));
    expect(await screen.findByRole("alert")).toHaveTextContent("boom");
    expect(screen.getByText("Rao reception")).toBeInTheDocument();
  });

  it("storage that throws does not crash", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => render(<MyEvents />)).not.toThrow();
    expect(screen.queryByTestId("my-events")).toBeNull();
  });
});
