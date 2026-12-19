import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { setDemoMode } from "../lib/demoMode";
import { setToken } from "../lib/storage";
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
const moved2 = { t01: ["g001"], t02: ["g002", "g003"] };

beforeEach(() => {
  window.localStorage.clear();
  setDemoMode(false);
  setToken("evT22", "tok");
});
afterEach(() => cleanup());

function withMetrics(id: string, assignment: Record<string, string[]>, guestsMoved?: number, guestsAdded?: number) {
  const s = t22Solve(id, assignment);
  s.result!.metrics = { ...s.result!.metrics, guestsMoved, guestsAdded };
  return s;
}

async function openStale() {
  for (const f of Object.values(m)) f.mockReset();
  window.localStorage.setItem("shaadi.stale.evT22", "r1");
  m.getEvent.mockResolvedValue({ ...t22Event, latestSolve: plan });
  render(<EventPage eventId="evT22" section="plan" />);
  return screen.findByTestId("reseat-banner");
}

async function recalc(next: ReturnType<typeof t22Solve>) {
  const banner = await openStale();
  m.startSolve.mockResolvedValue(next);
  fireEvent.click(within(banner).getByRole("button", { name: "Recalculate (keep most seats)" }));
}

describe("T34 re-seat result notice", () => {
  it("shows moved and added counts from metrics after a keep-seats recalculation", async () => {
    await recalc(withMetrics("r2", moved2, 3, 2));
    const el = await screen.findByTestId("reseat-result");
    expect(el).toHaveTextContent("3 guests moved, 2 added");
    expect(m.startSolve).toHaveBeenCalledWith("evT22", { keepSeatsFrom: "r1" });
    expect(el.textContent).not.toMatch(/AWS|solver|seed/i);
  });

  it("uses singular and zero forms", async () => {
    await recalc(withMetrics("r2", moved2, 1, 1));
    expect(await screen.findByTestId("reseat-result")).toHaveTextContent("1 guest moved, 1 added");
    cleanup();
    await recalc(withMetrics("r2", plan.result!.assignment, 0, 0));
    expect(await screen.findByTestId("reseat-result")).toHaveTextContent("No one moved, 0 added");
  });

  it("falls back to computed counts when metrics are absent", async () => {
    await recalc(withMetrics("r2", moved2));
    expect(await screen.findByTestId("reseat-result")).toHaveTextContent("1 guest moved, 0 added");
  });

  it("shows in demo mode and can be dismissed", async () => {
    setDemoMode(true);
    await recalc(withMetrics("r2", moved2, 2, 0));
    fireEvent.click(within(await screen.findByTestId("reseat-result")).getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("reseat-result")).toBeNull();
  });

  it("is not shown after Start fresh", async () => {
    const banner = await openStale();
    m.startSolve.mockResolvedValue(withMetrics("r2", moved2, 2, 0));
    fireEvent.click(within(banner).getByRole("button", { name: "Start fresh" }));
    await waitFor(() => expect(m.startSolve).toHaveBeenCalledWith("evT22", undefined));
    await waitFor(() => expect(screen.queryByTestId("reseat-banner")).toBeNull());
    expect(screen.queryByTestId("reseat-result")).toBeNull();
  });

  it("clears when another plan becomes current", async () => {
    await recalc(withMetrics("r2", moved2, 2, 0));
    await screen.findByTestId("reseat-result");
    m.startSolve.mockResolvedValue(t22Solve("r3", plan.result!.assignment));
    fireEvent.click(screen.getByRole("button", { name: "Find seating plan" }));
    await waitFor(() => expect(screen.queryByTestId("reseat-result")).toBeNull());
  });
});
