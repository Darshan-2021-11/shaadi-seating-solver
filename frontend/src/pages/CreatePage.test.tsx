import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { api } from "../api";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createFakeClient } from "../api/fake";
import type { EventView, SolveView } from "../api/types";
import { sampleEvent, sampleSolve } from "../test/sampleSolve";
import CreatePage from "./CreatePage";
import EventPage from "./EventPage";

vi.mock("../api", () => ({ api: { createEvent: vi.fn(), getEvent: vi.fn() }, ApiError: Error, API_MODE: "http" }));

afterEach(() => cleanup());

describe("CreatePage caps", () => {
  it("shows the 400-guest and 400-seat limits and no 60-table limit", () => {
    render(<CreatePage demo />);
    expect(screen.getByTestId("caps")).toHaveTextContent(
      "up to 400 guests, up to 400 seats total; 2–20 seats per table",
    );
    const tables = screen.getByLabelText("Number of tables") as HTMLInputElement;
    expect(tables).not.toHaveAttribute("max");
    const seats = screen.getByLabelText("Seats per table") as HTMLInputElement;
    expect(seats).toHaveAttribute("min", "2");
    expect(seats).toHaveAttribute("max", "20");
  });

  it("allows 100 tables while total seats stay within 400", () => {
    render(<CreatePage demo />);
    fireEvent.change(screen.getByLabelText("Seats per table"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Number of tables"), { target: { value: "100" } });
    expect(screen.getByRole("button", { name: "Create event" })).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Seats per table"), { target: { value: "5" } });
    expect(screen.getByText(/Total seats must be at most 400/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create event" })).toBeDisabled();
  });
});

describe("EventPage tables used", () => {
  it("shows tables used X of Y where Y is the event's table count", async () => {
    const solve: SolveView = sampleSolve;
    const event: EventView = { ...sampleEvent, eventId: "evTU", latestSolve: solve };
    vi.mocked(api.getEvent).mockResolvedValue(event);
    window.localStorage.setItem("shaadi.token.evTU", "tok");
    render(<EventPage eventId="evTU" section="plan" />);
    expect(await screen.findByTestId("tables-used")).toHaveTextContent(
      `tables used ${solve.result!.metrics.tablesUsed} of ${event.tables.length}`,
    );
    window.localStorage.removeItem("shaadi.token.evTU");
  });
});

describe("fake API", () => {
  it("accepts 100 tables, rejects over 400 seats, and deletes constraints", async () => {
    const fake = createFakeClient(() => {});
    const many = Array.from({ length: 100 }, (_, i) => ({
      label: `T${i + 1}`,
      capacity: 4,
      warmth: "neutral" as const,
      accessible: false,
    }));
    const { eventId } = await fake.createEvent({ name: "Big hall", tables: many });
    await expect(
      fake.createEvent({ name: "Too big", tables: [...many, { ...many[0], label: "T101" }] }),
    ).rejects.toMatchObject({ code: "INVALID_EVENT", status: 422 });
    await fake.importGuests(eventId, "name\nA\nB\n");
    const c = await fake.addConstraint(eventId, { kind: "APART", guestIds: ["g001", "g002"] });
    await expect(fake.deleteConstraint(eventId, c.id)).resolves.toEqual({ deleted: c.id });
    expect((await fake.getEvent(eventId)).constraints).toEqual([]);
    await expect(fake.deleteConstraint(eventId, c.id)).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
  });
});
