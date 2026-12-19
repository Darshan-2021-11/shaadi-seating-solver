import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { createFakeClient } from "../api/fake";
import { maxEndDate, todayUtc } from "../lib/dates";
import { addStoredEvent, listEvents, setToken } from "../lib/storage";
import { t22Event, t22Solve } from "../test/t22Fixtures";
import CreatePage from "./CreatePage";
import EventPage from "./EventPage";
import EventsPage from "./EventsPage";

vi.mock("../api", async () => {
  const { ApiError } = await import("../api/client");
  return {
    api: {
      createEvent: vi.fn(),
      getEvent: vi.fn(),
      rsvp: vi.fn(),
      startSolve: vi.fn(),
      getSolve: vi.fn(),
      setEndDate: vi.fn(),
      deleteEvent: vi.fn(),
    },
    ApiError,
    API_MODE: "http",
  };
});

const m = api as unknown as Record<string, ReturnType<typeof vi.fn>>;
const plan1 = t22Solve("r1", { t01: ["g001", "g002"], t02: ["g003"] });
const plan2 = t22Solve("r2", { t01: ["g001", "g002"], t02: ["g003", "g004"] });

beforeEach(() => {
  window.localStorage.clear();
  for (const f of Object.values(m)) f.mockReset();
});
afterEach(() => cleanup());

describe("re-seat needed banner", () => {
  async function openEvent() {
    setToken("evT22", "tok");
    m.getEvent.mockResolvedValue({ ...t22Event, latestSolve: plan1 });
    m.rsvp.mockResolvedValue({
      guestCount: 4,
      summary: t22Event.guestSummary,
      added: [{ id: "g004", name: "Meera Joshi", household: null, group: null, tags: [] }],
      removed: [],
      removedConstraints: [],
    });
    const view = render(<EventPage eventId="evT22" section="plan" />);
    await screen.findByTestId("seating-chart");
    return view;
  }

  // The sections render one at a time: add the guest in the Guests section, then return to the Plan section.
  async function addLateGuest(view: Awaited<ReturnType<typeof openEvent>>) {
    view.rerender(<EventPage eventId="evT22" section="guests" />);
    fireEvent.click(screen.getByRole("button", { name: "Add guests" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Meera Joshi" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to guest list" }));
    await screen.findByTestId("reseat-banner");
    view.rerender(<EventPage eventId="evT22" section="plan" />);
  }

  it("is absent on a fresh plan, appears after an RSVP, and clears when the new plan finishes", async () => {
    const view = await openEvent();
    expect(screen.queryByTestId("reseat-banner")).toBeNull();
    expect(screen.queryByTestId("out-of-date")).toBeNull();

    await addLateGuest(view);
    const banner = screen.getByTestId("reseat-banner");
    expect(banner).toHaveTextContent("Your hall, guests or rules changed after this seating was made. Recalculate to update it.");
    expect(screen.getByTestId("out-of-date")).toHaveTextContent("Out of date");

    m.startSolve.mockResolvedValue(plan2);
    fireEvent.click(within(banner).getByRole("button", { name: "Recalculate (keep most seats)" }));
    await waitFor(() => expect(screen.queryByTestId("reseat-banner")).toBeNull());
    expect(m.startSolve).toHaveBeenCalledWith("evT22", { keepSeatsFrom: "r1" });
    expect(screen.queryByTestId("out-of-date")).toBeNull();
  });

  it("Full re-solve starts a plain solve and clears the banner", async () => {
    const view = await openEvent();
    await addLateGuest(view);
    m.startSolve.mockResolvedValue(plan2);
    fireEvent.click(within(screen.getByTestId("reseat-banner")).getByRole("button", { name: "Start fresh" }));
    await waitFor(() => expect(screen.queryByTestId("reseat-banner")).toBeNull());
    expect(m.startSolve).toHaveBeenCalledWith("evT22", undefined);
  });

  it("can be dismissed, and the plan stays marked out of date", async () => {
    const view = await openEvent();
    await addLateGuest(view);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("reseat-banner")).toBeNull();
    expect(screen.getByTestId("out-of-date")).toBeInTheDocument();
  });
});

describe("F7 end date on the Create page", () => {
  it("shows the themed optional date with helper text and bounds, and sends endDate", async () => {
    m.createEvent.mockResolvedValue({
      eventId: "evNew",
      editToken: "tok",
      event: { ...t22Event, eventId: "evNew", endDate: "2027-01-05" },
    });
    render(<CreatePage demo />);
    const input = screen.getByLabelText(/Event ends on/) as HTMLInputElement;
    expect(input.type).toBe("date");
    expect(input.min).toBe(todayUtc());
    expect(input.max).toBe(maxEndDate());
    expect(screen.getByText("All data is deleted 7 days after this date")).toBeInTheDocument();
    const ok = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    fireEvent.change(input, { target: { value: ok } });
    fireEvent.click(screen.getByRole("button", { name: "Create event" }));
    await waitFor(() => expect(m.createEvent).toHaveBeenCalled());
    expect(m.createEvent.mock.calls[0][0]).toMatchObject({ endDate: ok });
    expect(listEvents()[0].endDate).toBe(ok);
  });

  it("omits endDate when left empty", async () => {
    m.createEvent.mockResolvedValue({ eventId: "evNew", editToken: "tok", event: { ...t22Event, eventId: "evNew" } });
    render(<CreatePage demo />);
    fireEvent.click(screen.getByRole("button", { name: "Create event" }));
    await waitFor(() => expect(m.createEvent).toHaveBeenCalled());
    expect(m.createEvent.mock.calls[0][0]).not.toHaveProperty("endDate");
  });

  it("blocks a past date", () => {
    render(<CreatePage demo />);
    fireEvent.change(screen.getByLabelText(/Event ends on/), { target: { value: "2020-01-01" } });
    expect(screen.getByRole("button", { name: "Create event" })).toBeDisabled();
  });
});

describe("F7 end date on the Events page", () => {
  const future = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  const later = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  let ends: Record<string, string> = {};

  beforeEach(() => {
    addStoredEvent({ eventId: "ev1", name: "Mehta wedding", createdAt: "2026-12-19T10:00:00Z", endDate: future });
    addStoredEvent({ eventId: "ev2", name: "Old sangeet", createdAt: "2026-01-01T10:00:00Z", endDate: "2026-02-01" });
    setToken("ev1", "t1");
    setToken("ev2", "t2");
    ends = { ev1: future, ev2: "2026-02-01" };
    m.getEvent.mockImplementation((id: string) =>
      Promise.resolve({
        ...t22Event,
        eventId: id,
        guests: [],
        endDate: ends[id],
        expiresAt: id === "ev1" ? 1_800_000_000 : 1_770_000_000,
      }),
    );
  });

  it("groups events into Active and Past and shows Deletes on", async () => {
    render(<EventsPage />);
    const active = screen.getByTestId("events-active");
    const past = screen.getByTestId("events-past");
    expect(within(active).getByText("Mehta wedding")).toBeInTheDocument();
    expect(within(past).getByText("Old sangeet")).toBeInTheDocument();
    await waitFor(() => expect(within(active).getByTestId("event-card-deletes")).toHaveTextContent(/Deletes on/));
    expect(within(past).getByTestId("event-card-deletes")).toHaveTextContent(/Deletes on/);
  });

  it("changes the end date through setEndDate and moves a past event to Active", async () => {
    m.setEndDate.mockImplementation((id: string, _t: string, endDate: string) => {
      ends[id] = endDate;
      return Promise.resolve({ ...t22Event, eventId: id, guests: [], endDate, expiresAt: 1_900_000_000 });
    });
    render(<EventsPage />);
    const past = screen.getByTestId("events-past");
    const change = await within(past).findByRole("button", { name: "Change end date for Old sangeet" });
    fireEvent.click(change);
    fireEvent.change(within(past).getByLabelText("New end date"), { target: { value: later } });
    fireEvent.click(within(past).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(m.setEndDate).toHaveBeenCalledWith("ev2", "t2", later));
    await waitFor(() => expect(screen.queryByTestId("events-past")).toBeNull());
    expect(within(screen.getByTestId("events-active")).getByText("Old sangeet")).toBeInTheDocument();
    expect(listEvents().find((e) => e.eventId === "ev2")?.endDate).toBe(later);
  });
});

describe("F7 fake API", () => {
  it("computes expiresAt per contract and validates endDate", async () => {
    const fake = createFakeClient(() => {});
    const tables = [{ label: "T1", capacity: 4, warmth: "neutral" as const, accessible: false }];
    const plain = await fake.createEvent({ name: "No end", tables });
    expect(plain.event.endDate).toBeNull();
    expect(plain.event.expiresAt).toBe(Math.floor((Date.parse(plain.event.createdAt) + 30 * 86_400_000) / 1000));

    const end = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const ended = await fake.createEvent({ name: "Ends", tables, endDate: end });
    // end of the end date, 23:59:59 IST, plus 7 days
    expect(ended.event.expiresAt).toBe(Math.floor((Date.parse(`${end}T23:59:59+05:30`) + 7 * 86_400_000) / 1000));

    await expect(fake.createEvent({ name: "Past", tables, endDate: "2020-01-01" })).rejects.toMatchObject({ code: "INVALID_EVENT", status: 422 });
    const far = new Date(Date.now() + 400 * 86_400_000).toISOString().slice(0, 10);
    await expect(fake.createEvent({ name: "Far", tables, endDate: far })).rejects.toMatchObject({ code: "INVALID_EVENT" });

    const next = new Date(Date.now() + 9 * 86_400_000).toISOString().slice(0, 10);
    const patched = await fake.setEndDate!(plain.eventId, plain.editToken, next);
    expect(patched.endDate).toBe(next);
    expect(patched.expiresAt).toBe(Math.floor((Date.parse(`${next}T23:59:59+05:30`) + 7 * 86_400_000) / 1000));
    expect((await fake.getEvent(plain.eventId)).endDate).toBe(next);
    await expect(fake.setEndDate!(plain.eventId, plain.editToken, "2020-01-01")).rejects.toMatchObject({ status: 422 });
  });
});
