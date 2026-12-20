import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import type { ReseatPreviewResponse } from "../api/types";
import { setDemoMode } from "../lib/demoMode";
import { setToken } from "../lib/storage";
import { t22Event, t22Solve } from "../test/t22Fixtures";
import EventPage from "./EventPage";

vi.mock("../api", async () => {
  const { ApiError } = await import("../api/client");
  return {
    api: {
      getEvent: vi.fn(),
      startSolve: vi.fn(),
      getSolve: vi.fn(),
      reseatPreview: vi.fn(),
      acceptReseat: vi.fn(),
      evaluatePlan: vi.fn(),
    },
    ApiError,
    API_MODE: "http",
    apiRegion: () => "ap-south-1",
  };
});

const m = api as unknown as Record<string, ReturnType<typeof vi.fn>>;
const plan = t22Solve("r1", { t01: ["g001", "g002"], t02: ["g003"] });
const movedAssignment = { t01: ["g001"], t02: ["g002", "g003"] };

function previewResponse(over: Partial<ReseatPreviewResponse> = {}): ReseatPreviewResponse {
  const solve = { ...t22Solve("p1", movedAssignment), status: "PREVIEW" as const };
  solve.result!.score = 9;
  return {
    status: "OPTIMAL",
    cap: 10,
    message: "Best possible plan: 1 existing guests change tables.",
    seconds: 0.5,
    basedOn: "r1",
    suggestedCap: undefined,
    moved: 1,
    added: 0,
    solve,
    ...over,
  };
}

beforeEach(() => {
  window.localStorage.clear();
  setDemoMode(false);
  setToken("evT22", "tok");
  for (const f of Object.values(m)) f.mockReset();
  window.localStorage.setItem("shaadi.stale.evT22", "r1");
  m.getEvent.mockResolvedValue({ ...t22Event, latestSolve: plan });
});
afterEach(() => cleanup());

async function open() {
  render(<EventPage eventId="evT22" section="plan" />);
  return within(await screen.findByTestId("reseat-banner"));
}

describe("Chaos Cap re-seat", () => {
  it("offers the five caps in plain words and keeps Recalculate", async () => {
    const banner = await open();
    const picker = banner.getByLabelText("Most people allowed to change tables") as HTMLSelectElement;
    expect([...picker.options].map((o) => o.textContent)).toEqual(["0", "10", "20", "50", "Unlimited"]);
    expect(banner.getByRole("button", { name: "Recalculate (keep most seats)" })).toBeEnabled();
  });

  it("previews with the chosen cap, highlights who moves, and does not save", async () => {
    m.reseatPreview.mockResolvedValue(previewResponse({ cap: 20 }));
    const banner = await open();
    fireEvent.change(banner.getByLabelText("Most people allowed to change tables"), { target: { value: "20" } });
    fireEvent.click(banner.getByRole("button", { name: "Preview re-seat" }));
    const card = await screen.findByTestId("reseat-preview");
    expect(m.reseatPreview).toHaveBeenCalledWith("evT22", "tok", 20);
    expect(card).toHaveTextContent("1 person would change tables, 0 added");
    expect(card).toHaveTextContent("Score 9 (now 5)");
    expect(card).toHaveTextContent("Nothing is saved until you accept");
    expect(document.querySelectorAll('[data-status="moved"]')).toHaveLength(1);
    expect(m.acceptReseat).not.toHaveBeenCalled();
    expect(m.startSolve).not.toHaveBeenCalled();
  });

  it("Unlimited sends null", async () => {
    m.reseatPreview.mockResolvedValue(previewResponse({ cap: null }));
    const banner = await open();
    fireEvent.change(banner.getByLabelText("Most people allowed to change tables"), { target: { value: "any" } });
    fireEvent.click(banner.getByRole("button", { name: "Preview re-seat" }));
    await screen.findByTestId("reseat-preview");
    expect(m.reseatPreview).toHaveBeenCalledWith("evT22", "tok", null);
  });

  it("Accept makes it the plan and shows the result notice", async () => {
    m.reseatPreview.mockResolvedValue(previewResponse());
    const accepted = t22Solve("r2", movedAssignment);
    accepted.result!.metrics = { ...accepted.result!.metrics, guestsMoved: 1, guestsAdded: 0 };
    m.acceptReseat.mockResolvedValue(accepted);
    const banner = await open();
    fireEvent.click(banner.getByRole("button", { name: "Preview re-seat" }));
    const card = await screen.findByTestId("reseat-preview");
    fireEvent.click(within(card).getByRole("button", { name: "Accept this plan" }));
    expect(await screen.findByTestId("reseat-result")).toHaveTextContent("1 guest moved, 0 added");
    expect(m.acceptReseat).toHaveBeenCalledWith("evT22", "tok", "p1");
    expect(screen.queryByTestId("reseat-preview")).toBeNull();
    await waitFor(() => expect(screen.queryByTestId("reseat-banner")).toBeNull());
  });

  it("Discard drops the preview and leaves the plan alone", async () => {
    m.reseatPreview.mockResolvedValue(previewResponse());
    const banner = await open();
    fireEvent.click(banner.getByRole("button", { name: "Preview re-seat" }));
    const card = await screen.findByTestId("reseat-preview");
    fireEvent.click(within(card).getByRole("button", { name: "Discard" }));
    expect(screen.queryByTestId("reseat-preview")).toBeNull();
    expect(document.querySelectorAll('[data-status="moved"]')).toHaveLength(0);
    expect(m.acceptReseat).not.toHaveBeenCalled();
    expect(screen.getByTestId("reseat-banner")).toBeInTheDocument();
  });

  it("explains an infeasible cap and suggests the next one", async () => {
    m.reseatPreview.mockResolvedValue(
      previewResponse({
        status: "INFEASIBLE",
        cap: 0,
        suggestedCap: 10,
        solve: null,
        moved: undefined,
        added: undefined,
        message: "No plan fits with at most 0 people moving. Try 10.",
      }),
    );
    const banner = await open();
    fireEvent.change(banner.getByLabelText("Most people allowed to change tables"), { target: { value: "0" } });
    fireEvent.click(banner.getByRole("button", { name: "Preview re-seat" }));
    const card = await screen.findByTestId("reseat-infeasible");
    expect(card).toHaveTextContent("No plan fits with at most 0 people moving. Try 10.");
    expect(within(card).queryByRole("button", { name: "Accept this plan" })).toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByTestId("reseat-infeasible")).toBeNull();
  });

  it("shows an error when the preview request fails", async () => {
    m.reseatPreview.mockRejectedValue(new Error("boom"));
    const banner = await open();
    fireEvent.click(banner.getByRole("button", { name: "Preview re-seat" }));
    expect(await screen.findByText("boom")).toBeInTheDocument();
  });
});

describe("hard rules impossible and solver label", () => {
  function planWith(extra: Record<string, unknown>) {
    const s = t22Solve("r1", { t01: ["g001", "g002"], t02: ["g003"] });
    Object.assign(s.result!, extra);
    return s;
  }

  it("shows the plain message in the scoreboard area", async () => {
    window.localStorage.removeItem("shaadi.stale.evT22");
    m.getEvent.mockResolvedValue({
      ...t22Event,
      latestSolve: planWith({
        solver: "annealing",
        hardRulesImpossible: true,
        message: "No seating can satisfy every rule with this hall; the plan below breaks as few as possible.",
      }),
    });
    render(<EventPage eventId="evT22" section="plan" />);
    expect(await screen.findByTestId("rules-impossible")).toHaveTextContent(
      "No seating can satisfy every rule with this hall; the plan below breaks as few as possible.",
    );
  });

  it("names the solver in demo mode only", async () => {
    window.localStorage.removeItem("shaadi.stale.evT22");
    m.getEvent.mockResolvedValue({ ...t22Event, latestSolve: planWith({ solver: "cpsat-fallback" }) });
    setDemoMode(true);
    render(<EventPage eventId="evT22" section="plan" />);
    expect(await screen.findByTestId("tile-solver")).toHaveTextContent("CP-SAT fallback");
    cleanup();
    setDemoMode(false);
    render(<EventPage eventId="evT22" section="plan" />);
    await screen.findByTestId("scoreboard");
    expect(screen.queryByTestId("tile-solver")).toBeNull();
  });
});
