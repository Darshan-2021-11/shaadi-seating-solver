import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import ExportBar from "../components/ExportBar";
import { eventHash } from "../lib/router";
import { addStoredEvent, setToken } from "../lib/storage";
import { t22Event, t22Solve } from "../test/t22Fixtures";
import EventPage from "./EventPage";

vi.mock("../api", async () => {
  const { ApiError } = await import("../api/client");
  return {
    api: { getEvent: vi.fn(), setEndDate: vi.fn(), deleteEvent: vi.fn() },
    ApiError,
    API_MODE: "http",
  };
});

const m = api as unknown as Record<string, ReturnType<typeof vi.fn>>;
const plan = t22Solve("r1", { t01: ["g001", "g002"], t02: ["g003"] });

beforeEach(() => {
  window.localStorage.clear();
  for (const f of Object.values(m)) f.mockReset();
  setToken("evT22", "tok");
  addStoredEvent({ eventId: "evT22", name: "T22 wedding", createdAt: "2026-12-19T00:00:00Z" });
  addStoredEvent({ eventId: "evOld", name: "Old sangeet", createdAt: "2026-01-01T00:00:00Z", endDate: "2026-02-01" });
});
afterEach(() => cleanup());

describe("sidebar layout", () => {
  it("shows the events switcher and the section nav with statuses, and one section at a time", async () => {
    m.getEvent.mockResolvedValue({ ...t22Event, latestSolve: plan, expiresAt: 1_800_000_000 });
    render(<EventPage eventId="evT22" section="plan" />);
    await screen.findByTestId("seating-chart");

    const events = screen.getByTestId("shell-events");
    expect(within(events).getByText("T22 wedding").closest("a")).toHaveAttribute("aria-current", "true");
    expect(within(events).getByText("Old sangeet")).toBeInTheDocument();
    expect(within(events).getByText("Active")).toBeInTheDocument();
    expect(within(events).getByText("Past")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /New event/ })).toHaveAttribute("href", "#/new");

    const nav = screen.getByTestId("section-nav");
    expect(within(nav).getByTestId("nav-guests")).toHaveTextContent("3");
    expect(within(nav).getByTestId("nav-rules")).toHaveTextContent("0");
    expect(within(nav).getByTestId("nav-plan")).toHaveTextContent("Done");
    expect(within(nav).getByTestId("nav-plan")).toHaveAttribute("href", eventHash("evT22", "plan"));
    expect(within(nav).queryByText("Share")).toBeNull();
    // Layout v2: exactly Hall, Guests, Rules, Plan.
    expect(within(nav).getAllByRole("link").map((a) => a.getAttribute("data-testid"))).toEqual([
      "nav-hall",
      "nav-guests",
      "nav-rules",
      "nav-plan",
    ]);

    // Header items stay visible; other sections are not rendered.
    expect(screen.getByRole("heading", { name: "T22 wedding" })).toBeInTheDocument();
    expect(screen.getByTestId("deletes-on")).toHaveTextContent("Deletes on");
    expect(screen.getByRole("button", { name: /Delete event/ })).toBeInTheDocument();
    expect(screen.queryByTestId("hall-editor")).toBeNull();
    expect(screen.queryByLabelText("Name")).toBeNull();
  });

  it("opens the first incomplete section when the route has none", async () => {
    m.getEvent.mockResolvedValue({ ...t22Event, guests: [], guestSummary: null });
    const { unmount } = render(<EventPage eventId="evT22" />);
    await waitFor(() => expect(screen.getByTestId("nav-guests")).toHaveAttribute("aria-current", "page"));
    unmount();
    m.getEvent.mockResolvedValue(t22Event);
    render(<EventPage eventId="evT22" />);
    await waitFor(() => expect(screen.getByTestId("nav-rules")).toHaveAttribute("aria-current", "page"));
  });
});

describe("print P1", () => {
  const guests = Array.from({ length: 30 }, (_, i) => ({
    id: `g${i}`,
    name: `Guest ${i}`,
    household: null,
    group: null,
    tags: [] as [],
  }));

  it("prints exactly one flat card per occupied table, with the event name in the footer", () => {
    const ev = { ...t22Event, endDate: "2026-12-20" };
    render(<ExportBar event={ev} solve={plan} />);
    const cards = screen.getAllByTestId("table-card");
    expect(cards).toHaveLength(2);
    expect(cards.map((c) => c.querySelector(".ptc-label")?.textContent)).toEqual(["T1", "T2"]);
    for (const c of cards) expect(c.querySelector(".ptc-foot")).toHaveTextContent("T22 wedding");
    expect(document.body.querySelectorAll(".ptc-label")).toHaveLength(2);
    expect(document.body.querySelectorAll(".print-tables")).toHaveLength(1);
    expect(screen.getAllByTestId("place-card")[0].querySelector(".ppc-foot")).toHaveTextContent("T22 wedding");
  });

  it("paginates place cards 24 per page and keeps one table card for a large table", () => {
    const ev = { ...t22Event, guests, tables: [{ ...t22Event.tables[0], capacity: 30 }] };
    const s = t22Solve("r2", { t01: guests.map((g) => g.id) });
    render(<ExportBar event={ev} solve={s} />);
    expect(screen.getAllByTestId("table-card")).toHaveLength(1);
    expect(document.body.querySelectorAll(".print-place-page")).toHaveLength(2);
    expect(document.body.querySelectorAll(".print-place-page")[0].querySelectorAll(".print-place-card")).toHaveLength(24);
  });
});

describe("delete from the header", () => {
  it("asks for confirmation", async () => {
    m.getEvent.mockResolvedValue(t22Event);
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<EventPage eventId="evT22" section="hall" />);
    fireEvent.click(await screen.findByRole("button", { name: /Delete event/ }));
    expect(confirm).toHaveBeenCalled();
    expect(m.deleteEvent).not.toHaveBeenCalled();
    confirm.mockRestore();
  });
});
