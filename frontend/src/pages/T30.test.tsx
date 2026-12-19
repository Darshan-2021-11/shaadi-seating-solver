import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { ApiError } from "../api/client";
import { setDemoMode } from "../lib/demoMode";
import { getStaleRun, setToken } from "../lib/storage";
import { t22Event, t22Solve } from "../test/t22Fixtures";
import EventPage from "./EventPage";

vi.mock("../api", async () => {
  const { ApiError } = await import("../api/client");
  return {
    api: {
      getEvent: vi.fn(),
      updateTables: vi.fn(),
      rsvp: vi.fn(),
      addConstraint: vi.fn(),
      deleteConstraint: vi.fn(),
      pinGuest: vi.fn(),
      startSolve: vi.fn(),
      getSolve: vi.fn(),
    },
    ApiError,
    API_MODE: "http",
    apiRegion: () => "ap-south-1",
  };
});

const m = api as unknown as Record<string, ReturnType<typeof vi.fn>>;
const plan = t22Solve("r1", { t01: ["g001", "g002"], t02: ["g003"] });
const plan2 = t22Solve("r2", { t01: ["g001", "g002"], t02: ["g003"] });
const ruled = {
  ...t22Event,
  latestSolve: plan,
  constraints: [{ id: "c1", kind: "APART" as const, guestIds: ["g002", "g003"] }],
};
const POPUP = "Your hall, guests or rules changed after this seating was made. Recalculate to update it.";

beforeEach(() => {
  window.localStorage.clear();
  setDemoMode(false);
  for (const f of Object.values(m)) f.mockReset();
  setToken("evT22", "tok");
});
afterEach(() => cleanup());

async function open(section: "hall" | "guests" | "rules" | "plan", extra = {}) {
  m.getEvent.mockResolvedValue({ ...ruled, ...extra });
  const view = render(<EventPage eventId="evT22" section={section} />);
  await screen.findByRole("heading", { level: 2, name: "T22 wedding" });
  return view;
}

async function popup() {
  const el = await screen.findByTestId("reseat-banner");
  expect(el).toHaveTextContent(POPUP);
  expect(screen.getByTestId("nav-plan")).toHaveTextContent("Out of date");
  return el;
}

describe("plain plan wording (demo off)", () => {
  it("has no attempt, run or seed text on the Plan section", async () => {
    await open("plan");
    const page = screen.getByTestId("solve-panel").closest(".event-page") as HTMLElement;
    expect(screen.getByTestId("solve-panel")).toHaveTextContent("Here's the best seating we found in 5s");
    expect(page.textContent ?? "").not.toMatch(/attempt|\bruns?\b|seed|best of/i);
    expect(screen.queryByTestId("tile-runs")).toBeNull();
    expect(screen.getByText("Rules broken")).toBeInTheDocument();
  });

  it("demo mode keeps the seed chips and the AWS caption", async () => {
    setDemoMode(true);
    await open("plan");
    expect(screen.getByTestId("scoreboard")).toHaveTextContent("seed 1: 5");
    expect(screen.getByText("Best of 4 parallel runs on AWS Step Functions + Lambda")).toBeInTheDocument();
    expect(screen.getByTestId("solve-panel")).toHaveTextContent("best of 4");
  });
});

describe("recalculate popup", () => {
  it("appears after a successful hall save", async () => {
    await open("hall");
    const saved = { ...ruled, tables: [ruled.tables[0], { ...ruled.tables[1], capacity: 5 }] };
    m.updateTables.mockResolvedValue(saved);
    m.getEvent.mockResolvedValue(saved);
    fireEvent.click(screen.getByRole("button", { name: "More seats at T2" }));
    fireEvent.click(screen.getByRole("button", { name: "Save hall" }));
    await popup();
    expect(getStaleRun("evT22")).toBe("r1");
  });

  it("appears after a guest is added", async () => {
    await open("guests");
    m.rsvp.mockResolvedValue({ guestCount: 4, summary: null, added: [{ id: "g004" }], removed: [], removedConstraints: [] });
    fireEvent.click(screen.getByRole("button", { name: "Add guests" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Meera Joshi" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to guest list" }));
    await popup();
  });

  it("appears after a guest is removed", async () => {
    await open("guests");
    m.rsvp.mockResolvedValue({ guestCount: 2, summary: null, added: [], removed: ["g003"], removedConstraints: [] });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Remove Neel Verma" }));
    await popup();
  });

  it("appears after a rule is added", async () => {
    await open("rules", { constraints: [] });
    m.addConstraint.mockResolvedValue({ id: "c2", kind: "APART", guestIds: ["g002", "g003"] });
    for (const [label, name] of [
      ["Guest A", "Ramesh Mama"],
      ["Guest B", "Neel Verma"],
    ]) {
      const input = screen.getByLabelText(label);
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value: name } });
      fireEvent.click(screen.getByRole("option", { name: new RegExp(name) }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Add rule" }));
    await popup();
  });

  it("appears after a rule is removed", async () => {
    await open("rules");
    m.deleteConstraint.mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole("button", { name: /^Remove rule APART/ }));
    await popup();
  });

  it("appears after a guest is pinned", async () => {
    await open("rules", { constraints: [] });
    m.pinGuest.mockResolvedValue({ id: "c3", kind: "PIN", guestIds: ["g003"], tableId: "t01" });
    fireEvent.click(screen.getByLabelText("Pin to table"));
    const input = screen.getByLabelText("Guest");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Neel Verma" } });
    fireEvent.click(screen.getByRole("option", { name: /Neel Verma/ }));
    fireEvent.click(screen.getByLabelText("Table"));
    fireEvent.click(screen.getByRole("option", { name: /T1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Pin guest" }));
    await popup();
  });

  it("does not appear when no plan exists yet", async () => {
    await open("hall", { latestSolve: null });
    m.updateTables.mockResolvedValue({ ...ruled, latestSolve: null, tables: [ruled.tables[0]] });
    fireEvent.click(screen.getByRole("button", { name: "Remove T2" }));
    fireEvent.click(screen.getByRole("button", { name: "Save hall" }));
    await waitFor(() => expect(m.updateTables).toHaveBeenCalled());
    expect(screen.queryByTestId("reseat-banner")).toBeNull();
  });

  it("persists across a remount, shows inline on the Plan section, and clears after recalculation", async () => {
    window.localStorage.setItem("shaadi.stale.evT22", "r1");
    const view = await open("plan");
    await popup();
    expect(screen.getByTestId("reseat-inline")).toHaveTextContent("out of date");
    view.unmount();

    m.startSolve.mockResolvedValue(plan2);
    await open("plan");
    const el = await popup();
    fireEvent.click(within(el).getByRole("button", { name: "Recalculate (keep most seats)" }));
    await waitFor(() => expect(screen.queryByTestId("reseat-banner")).toBeNull());
    expect(m.startSolve).toHaveBeenCalledWith("evT22", { keepSeatsFrom: "r1" });
    expect(screen.getByTestId("nav-plan")).not.toHaveTextContent("Out of date");
    expect(getStaleRun("evT22")).toBeNull();
  });

  it("Start fresh runs a full solve", async () => {
    window.localStorage.setItem("shaadi.stale.evT22", "r1");
    await open("plan");
    const el = await popup();
    m.startSolve.mockResolvedValue(plan2);
    fireEvent.click(within(el).getByRole("button", { name: "Start fresh" }));
    await waitFor(() => expect(screen.queryByTestId("reseat-banner")).toBeNull());
    expect(m.startSolve).toHaveBeenCalledWith("evT22", undefined);
  });
});

describe("hall save errors", () => {
  async function failWith(err: unknown) {
    await open("hall");
    m.updateTables.mockRejectedValue(err);
    fireEvent.click(screen.getByRole("button", { name: "More seats at T2" }));
    fireEvent.click(screen.getByRole("button", { name: "Save hall" }));
    return screen.findByTestId("hall-error");
  }

  it("says the server could not be reached on a network failure, and Retry saves again", async () => {
    const el = await failWith(new ApiError("NETWORK", "Could not reach the API", 0));
    expect(el).toHaveTextContent("Couldn't save the hall: Couldn't reach the server");
    m.updateTables.mockResolvedValue({ ...ruled, tables: [ruled.tables[0], { ...ruled.tables[1], capacity: 5 }] });
    fireEvent.click(within(el).getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(m.updateTables).toHaveBeenCalledTimes(2));
  });

  it("shows the 422 message", async () => {
    const el = await failWith(new ApiError("CONFLICTING_CONSTRAINTS", "Table T2 cannot be removed", 422));
    expect(el).toHaveTextContent("Couldn't save the hall: Table T2 cannot be removed");
    expect(el).not.toHaveTextContent("reach the server");
    expect(screen.queryByTestId("reseat-banner")).toBeNull();
  });
});
