import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { ApiError } from "../api/client";
import { createFakeClient } from "../api/fake";
import App from "../App";
import { legacyRedirect } from "../lib/router";
import { setToken } from "../lib/storage";
import { t22Event, t22Solve } from "../test/t22Fixtures";
import CreatePage from "./CreatePage";
import EventPage from "./EventPage";

vi.mock("../api", async () => {
  const { ApiError } = await import("../api/client");
  return {
    api: {
      createEvent: vi.fn(),
      getEvent: vi.fn(),
      updateTables: vi.fn(),
      shareEvent: vi.fn(),
      rsvp: vi.fn(),
      startSolve: vi.fn(),
      getSolve: vi.fn(),
    },
    ApiError,
    API_MODE: "http",
  };
});

const m = api as unknown as Record<string, ReturnType<typeof vi.fn>>;
const plan = t22Solve("r1", { t01: ["g001", "g002"], t02: ["g003"] });
const tile = (label: string) => screen.getByLabelText(`Label of table ${label.replace("T", "")}`).closest("li") as HTMLElement;

beforeEach(() => {
  window.localStorage.clear();
  for (const f of Object.values(m)) f.mockReset();
  setToken("evT22", "tok");
});
afterEach(() => cleanup());

describe("F9 hall editor", () => {
  async function openHall(extra = {}) {
    m.getEvent.mockResolvedValue({ ...t22Event, ...extra });
    render(<EventPage eventId="evT22" section="hall" />);
    await screen.findByTestId("hall-editor");
  }

  it("shows a tile per table with live totals, and adds a table", async () => {
    await openHall();
    expect(screen.getAllByTestId("hall-tile")).toHaveLength(2);
    expect(screen.getByTestId("hall-total")).toHaveTextContent("2 tables, 8 seats");
    fireEvent.click(screen.getByRole("button", { name: "Add table" }));
    expect(screen.getAllByTestId("hall-tile")).toHaveLength(3);
    expect(screen.getByTestId("hall-total")).toHaveTextContent("3 tables, 12 seats");
    expect(screen.getByLabelText("Label of table 3")).toHaveValue("T3");
  });

  it("changes seats within 2 to 20, warmth and accessible, and saves the whole hall with ids", async () => {
    await openHall();
    const saved = { ...t22Event, tables: [{ ...t22Event.tables[0] }, { ...t22Event.tables[1], capacity: 5, warmth: "draughty", accessible: true }] };
    m.updateTables.mockResolvedValue(saved);
    fireEvent.click(screen.getByRole("button", { name: "More seats at T2" }));
    expect(within(tile("T2")).getByLabelText("T2 seats")).toHaveTextContent("5");
    fireEvent.click(screen.getByRole("radio", { name: "Draughty at T2" }));
    expect(screen.getByRole("radio", { name: "Draughty at T2" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Normal at T2" })).toHaveAttribute("aria-checked", "false");
    fireEvent.click(screen.getByRole("checkbox", { name: "Accessible T2" }));
    expect(screen.getByTestId("hall-total")).toHaveTextContent("2 tables, 9 seats");
    fireEvent.click(screen.getByRole("button", { name: "Save hall" }));
    await waitFor(() => expect(m.updateTables).toHaveBeenCalled());
    expect(m.updateTables).toHaveBeenCalledWith("evT22", "tok", [
      { id: "t01", label: "T1", capacity: 4, warmth: "warm", accessible: true },
      { id: "t02", label: "T2", capacity: 5, warmth: "draughty", accessible: true },
    ]);
  });

  it("stops the stepper at 2 and 20", async () => {
    await openHall();
    for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole("button", { name: "Fewer seats at T2" }));
    expect(within(tile("T2")).getByLabelText("T2 seats")).toHaveTextContent("2");
    expect(screen.getByRole("button", { name: "Fewer seats at T2" })).toBeDisabled();
    for (let i = 0; i < 25; i++) fireEvent.click(screen.getByRole("button", { name: "More seats at T2" }));
    expect(within(tile("T2")).getByLabelText("T2 seats")).toHaveTextContent("20");
    expect(screen.getByRole("button", { name: "More seats at T2" })).toBeDisabled();
  });

  it("removes a table and sends the remaining ids, new tables without id", async () => {
    await openHall();
    m.updateTables.mockResolvedValue(t22Event);
    fireEvent.click(screen.getByRole("button", { name: "Add table" }));
    fireEvent.change(screen.getByLabelText("Label of table 3"), { target: { value: "Garden" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Accessible Garden" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove T1" }));
    expect(screen.getByTestId("hall-total")).toHaveTextContent("2 tables, 8 seats");
    fireEvent.click(screen.getByRole("button", { name: "Save hall" }));
    await waitFor(() => expect(m.updateTables).toHaveBeenCalled());
    expect(m.updateTables.mock.calls[0][2]).toEqual([
      { id: "t02", label: "T2", capacity: 4, warmth: "neutral", accessible: false },
      { label: "Garden", capacity: 4, warmth: "neutral", accessible: true },
    ]);
  });

  it("warns before saving when seats are below guests or accessible seats below wheelchair users", async () => {
    await openHall();
    fireEvent.click(screen.getByRole("checkbox", { name: "Accessible T1" }));
    expect(screen.getByTestId("hall-warning")).toHaveTextContent("0 accessible seats for 1 wheelchair users");
    expect(screen.getByRole("button", { name: "Save hall" })).toBeDisabled();
  });

  it("warns when seats fall below the guest count", async () => {
    await openHall({ guests: [...t22Event.guests, ...Array.from({ length: 4 }, (_, i) => ({ id: `x${i}`, name: `Extra ${i}`, household: null, group: null, tags: [] as [] }))] });
    expect(screen.queryByTestId("hall-warning")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove T2" }));
    expect(screen.getByTestId("hall-warning")).toHaveTextContent("4 seats for 7 guests");
    expect(screen.getByRole("button", { name: "Save hall" })).toBeDisabled();
  });

  it("blocks duplicate labels", async () => {
    await openHall();
    fireEvent.change(screen.getByLabelText("Label of table 2"), { target: { value: "t1" } });
    expect(screen.getByText(/used twice/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save hall" })).toBeDisabled();
  });

  it("shows a 422 message inline and keeps the edits; Discard reverts", async () => {
    await openHall();
    m.updateTables.mockRejectedValue(new ApiError("CONFLICTING_CONSTRAINTS", "Table T2 cannot be removed: Neel Verma is pinned to it", 422));
    fireEvent.click(screen.getByRole("button", { name: "Remove T2" }));
    fireEvent.click(screen.getByRole("button", { name: "Save hall" }));
    expect(await screen.findByTestId("hall-error")).toHaveTextContent("Neel Verma is pinned to it");
    expect(screen.getAllByTestId("hall-tile")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getAllByTestId("hall-tile")).toHaveLength(2);
    expect(screen.queryByTestId("hall-error")).toBeNull();
  });

  it("marks the plan out of date after a hall change", async () => {
    await openHall({ latestSolve: plan });
    const saved = { ...t22Event, latestSolve: plan, tables: [t22Event.tables[0], { ...t22Event.tables[1], capacity: 5 }] };
    m.updateTables.mockResolvedValue(saved);
    m.getEvent.mockResolvedValue(saved);
    fireEvent.click(screen.getByRole("button", { name: "More seats at T2" }));
    fireEvent.click(screen.getByRole("button", { name: "Save hall" }));
    expect(await screen.findByTestId("reseat-banner")).toHaveTextContent("hall, guests or rules changed");
    expect(screen.getByTestId("nav-plan")).toHaveTextContent("Out of date");
  });
});

describe("F9 create page reuses the editor", () => {
  it("shows the hall editor for the initial hall and sends the edited tables", async () => {
    m.createEvent.mockResolvedValue({ eventId: "evNew", editToken: "t", event: { ...t22Event, eventId: "evNew" } });
    render(<CreatePage demo />);
    expect(screen.getAllByTestId("hall-tile")).toHaveLength(14);
    expect(screen.getByTestId("hall-total")).toHaveTextContent("14 tables, 140 seats");
    fireEvent.click(screen.getByRole("radio", { name: "Draughty at T1" }));
    fireEvent.click(screen.getByRole("button", { name: "Add table" }));
    expect(screen.getByTestId("hall-total")).toHaveTextContent("15 tables, 150 seats");
    fireEvent.click(screen.getByRole("button", { name: "Create event" }));
    await waitFor(() => expect(m.createEvent).toHaveBeenCalled());
    const tables = m.createEvent.mock.calls[0][0].tables;
    expect(tables).toHaveLength(15);
    expect(tables[0]).toEqual({ label: "T1", capacity: 10, warmth: "draughty", accessible: false });
  });
});

describe("F9 guests section", () => {
  it("has import, the tabs with search, Add guests and per-row Remove, and no separate Late RSVP section", async () => {
    m.getEvent.mockResolvedValue(t22Event);
    render(<EventPage eventId="evT22" section="guests" />);
    expect(await screen.findByRole("tab", { name: "All guests" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Search by name/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add guests" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Neel Verma" })).toBeInTheDocument();
    expect(screen.queryByText(/RSVP'd late/)).toBeNull();
  });

  it("shows the upload control before guests are imported", async () => {
    m.getEvent.mockResolvedValue({ ...t22Event, guests: [], guestSummary: null });
    render(<EventPage eventId="evT22" section="guests" />);
    expect(await screen.findByLabelText("Upload guest CSV")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add guests" })).toBeNull();
  });
});

describe("F9 plan action bar", () => {
  it("has Download CSV, Print cards and Share link with the read-only note, and keeps the print portal", async () => {
    m.getEvent.mockResolvedValue({ ...t22Event, latestSolve: plan });
    m.shareEvent.mockResolvedValue({ viewToken: "VT" });
    render(<EventPage eventId="evT22" section="plan" />);
    const bar = await screen.findByTestId("export-bar");
    expect(within(bar).getByRole("button", { name: /Download CSV/ })).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: /Print table cards/ })).toBeInTheDocument();
    expect(screen.getByTestId("print-section")).toBeInTheDocument();
    expect(screen.getAllByTestId("table-card")).toHaveLength(2);
    fireEvent.click(within(bar).getByRole("button", { name: /Share link/ }));
    expect(screen.getByText(/Anyone with this link can view the seating plan, not edit it/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Create share link/ }));
    expect(await screen.findByTestId("share-url")).toHaveTextContent(`/#/v/evT22?t=VT`);
    expect(screen.getByRole("button", { name: /Copy link/ })).toBeInTheDocument();
  });

  it("has no action bar before a plan exists", async () => {
    m.getEvent.mockResolvedValue(t22Event);
    render(<EventPage eventId="evT22" section="plan" />);
    await screen.findByTestId("nav-plan");
    expect(screen.queryByTestId("export-bar")).toBeNull();
  });
});

describe("F9 old routes", () => {
  it("maps rsvp to guests and export and share to plan", () => {
    expect(legacyRedirect("#/e/ev1/rsvp")).toBe("#/e/ev1/guests");
    expect(legacyRedirect("#/e/ev1/export")).toBe("#/e/ev1/plan");
    expect(legacyRedirect("#/e/ev1/share")).toBe("#/e/ev1/plan");
    expect(legacyRedirect("#/e/ev1/hall")).toBeNull();
    expect(legacyRedirect("#/v/ev1?t=x")).toBeNull();
  });

  it.each([
    ["rsvp", "guests"],
    ["export", "plan"],
    ["share", "plan"],
  ])("redirects #/e/evT22/%s to #/e/evT22/%s", async (from, to) => {
    m.getEvent.mockResolvedValue({ ...t22Event, latestSolve: plan });
    window.location.hash = `#/e/evT22/${from}`;
    render(<App />);
    await waitFor(() => expect(window.location.hash).toBe(`#/e/evT22/${to}`));
    expect(await screen.findByTestId(`nav-${to}`)).toHaveAttribute("aria-current", "page");
  });
});

describe("fake API updateTables and draughty warmth", () => {
  async function setup() {
    const fake = createFakeClient(() => {});
    const tables = ["A", "B", "C"].map((label) => ({ label, capacity: 4, warmth: "neutral" as const, accessible: label === "A" }));
    const { eventId } = await fake.createEvent({ name: "Hall edit", tables });
    return { fake, eventId };
  }

  it("keeps ids, assigns new ids without reuse, and removes missing tables", async () => {
    const { fake, eventId } = await setup();
    let ev = await fake.updateTables!(eventId, "t", [
      { id: "t01", label: "A", capacity: 4, warmth: "warm", accessible: true },
      { id: "t02", label: "B", capacity: 6, warmth: "draughty", accessible: false },
    ]);
    expect(ev.tables.map((t) => [t.id, t.capacity, t.warmth])).toEqual([
      ["t01", 4, "warm"],
      ["t02", 6, "draughty"],
    ]);
    ev = await fake.updateTables!(eventId, "t", [...ev.tables, { label: "D", capacity: 4, warmth: "neutral", accessible: false }]);
    expect(ev.tables.map((t) => t.id)).toEqual(["t01", "t02", "t04"]);
    ev = await fake.updateTables!(eventId, "t", [
      ...ev.tables.filter((t) => t.id !== "t04"),
      { label: "E", capacity: 4, warmth: "neutral", accessible: false },
    ]);
    expect(ev.tables.map((t) => t.id)).toEqual(["t01", "t02", "t05"]);
  });

  it("validates labels, capacity, seats, accessibility and pins", async () => {
    const { fake, eventId } = await setup();
    const t = (label: string, extra = {}) => ({ label, capacity: 4, warmth: "neutral" as const, accessible: false, ...extra });
    await expect(fake.updateTables!(eventId, "t", [])).rejects.toMatchObject({ status: 422 });
    await expect(fake.updateTables!(eventId, "t", [t("A"), t("a")])).rejects.toMatchObject({ code: "INVALID_EVENT" });
    await expect(fake.updateTables!(eventId, "t", [t("A", { capacity: 21 })])).rejects.toMatchObject({ code: "INVALID_EVENT" });
    await expect(fake.updateTables!(eventId, "t", [t("A", { id: "t99" })])).rejects.toMatchObject({ status: 422 });
    await fake.importGuests(eventId, "name,tags\nAsha,wheelchair\nBo,\nCy,elder\nDee,\nEli,\nFay,\nGus,\nHal,\nIva,\n");
    await expect(fake.updateTables!(eventId, "t", [t("A", { accessible: true, id: "t01" })])).rejects.toMatchObject({ code: "NOT_ENOUGH_SEATS" });
    await expect(
      fake.updateTables!(eventId, "t", [t("A", { id: "t01", capacity: 20 }), t("B", { id: "t02" })]),
    ).rejects.toMatchObject({ code: "NOT_ENOUGH_SEATS" });
    await fake.pinGuest!(eventId, "t", "g003", "t03");
    await expect(
      fake.updateTables!(eventId, "t", [t("A", { id: "t01", accessible: true, capacity: 12 })]),
    ).rejects.toMatchObject({ code: "CONFLICTING_CONSTRAINTS", message: expect.stringContaining("Cy") });
    await expect(fake.setTableWarmth!(eventId, "t03", "draughty")).rejects.toMatchObject({ status: 422 });
    const ev = await fake.setTableWarmth!(eventId, "t02", "draughty");
    expect(ev.tables.find((x) => x.id === "t02")?.warmth).toBe("draughty");
  });

  it("treats guests from a removed table as new on keepSeatsFrom", async () => {
    const { fake, eventId } = await setup();
    await fake.importGuests(eventId, "name\nA1\nA2\nA3\nA4\nB1\nB2\n");
    let s = await fake.startSolve(eventId);
    for (let i = 0; i < 4 && s.status !== "DONE"; i++) s = await fake.getSolve(eventId, s.runId);
    expect(s.status).toBe("DONE");
    const onT01 = s.result!.assignment["t01"].length;
    await fake.updateTables!(eventId, "t", [
      { id: "t02", label: "B", capacity: 4, warmth: "neutral", accessible: false },
      { id: "t03", label: "C", capacity: 4, warmth: "neutral", accessible: false },
    ]);
    let k = await fake.startSolve(eventId, { keepSeatsFrom: s.runId });
    for (let i = 0; i < 4 && k.status !== "DONE"; i++) k = await fake.getSolve(eventId, k.runId);
    expect(k.status).toBe("DONE");
    expect(k.result!.metrics.guestsMoved).toBeGreaterThanOrEqual(onT01);
    expect(Object.keys(k.result!.assignment)).toEqual(["t02", "t03"]);
  });
});
