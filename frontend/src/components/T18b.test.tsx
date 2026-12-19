import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import type { EventView, SolveMetrics, SolveView } from "../api/types";
import ConstraintsPanel from "./ConstraintsPanel";
import GuestsSection from "./GuestsSection";
import Scoreboard from "./Scoreboard";
import SeatingChart from "./SeatingChart";

vi.mock("../api", () => {
  class ApiError extends Error {
    code: string;
    status: number;
    constructor(code: string, message: string, status: number) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  return {
    api: {
      addConstraint: vi.fn(),
      deleteConstraint: vi.fn(),
      pinGuest: vi.fn(),
      rsvp: vi.fn(),
      startSolve: vi.fn(),
      getSolve: vi.fn(),
    },
    ApiError,
  };
});

const m = api as unknown as Record<"pinGuest" | "rsvp" | "startSolve" | "getSolve", ReturnType<typeof vi.fn>>;

const event: EventView = {
  eventId: "ev1",
  name: "Test",
  createdAt: "2026-12-19T00:00:00Z",
  tables: [
    { id: "t01", label: "T1", capacity: 4, warmth: "warm", accessible: true },
    { id: "t02", label: "T2", capacity: 4, warmth: "neutral", accessible: false },
  ],
  guests: [
    { id: "g001", name: "Kamla Devi (Dadi)", household: "Sharma - Dadi", group: "Bride family", tags: ["elder", "wheelchair"] },
    { id: "g002", name: "Ramesh Mama", household: null, group: "Bride family", tags: [] },
    { id: "g003", name: "Neel Verma", household: null, group: "Groom family", tags: [] },
  ],
  guestSummary: { guests: 3, households: 1, groups: 2, elders: 1, wheelchair: 1 },
  constraints: [],
  latestSolve: null,
};

const solve = (assignment: Record<string, string[]>, metrics: Partial<SolveMetrics> = {}, runId = "r1"): SolveView => ({
  runId,
  status: "DONE",
  startedAt: "2026-12-19T10:00:00Z",
  finishedAt: "2026-12-19T10:00:05Z",
  executionArn: null,
  consoleUrl: null,
  error: null,
  result: {
    bestSeed: 1,
    score: 5,
    hardViolations: 0,
    violations: [],
    assignment,
    metrics: {
      guestsSeated: 3,
      tablesUsed: 2,
      eldersAtWarm: 1,
      eldersTotal: 1,
      withGroupmatePct: 66,
      apartSatisfied: 0,
      apartTotal: 0,
      togetherSatisfied: 0,
      togetherTotal: 0,
      ...metrics,
    },
    candidates: [{ seed: 1, score: 5, hardViolations: 0, elapsedMs: 100 }],
  },
});

function pick(label: string, name: string) {
  const input = screen.getByLabelText(label);
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: name } });
  fireEvent.click(screen.getByRole("option", { name: new RegExp(name) }));
}

function pickTable(label: string) {
  fireEvent.click(screen.getByLabelText("Table"));
  fireEvent.click(screen.getByRole("option", { name: new RegExp(`^${label}`) }));
}

describe("pins", () => {
  beforeEach(() => {
    for (const f of Object.values(m)) f.mockReset();
  });
  afterEach(() => cleanup());

  it("adds a pin through the table select", async () => {
    m.pinGuest.mockResolvedValue({ id: "c1", kind: "PIN", guestIds: ["g001"], tableId: "t01", createdAt: "x" });
    const onChanged = vi.fn();
    render(<ConstraintsPanel event={event} onChanged={onChanged} />);
    fireEvent.click(screen.getByLabelText("Pin to table"));
    pick("Guest", "Kamla");
    pickTable("T1");
    fireEvent.click(screen.getByRole("button", { name: "Pin guest" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(m.pinGuest).toHaveBeenCalledWith("ev1", expect.any(String), "g001", "t01");
  });

  it("shows the server message on 422", async () => {
    m.pinGuest.mockRejectedValue(new Error("Kamla Devi (Dadi) uses a wheelchair, and table T2 is not wheelchair accessible"));
    render(<ConstraintsPanel event={event} onChanged={() => {}} />);
    fireEvent.click(screen.getByLabelText("Pin to table"));
    pick("Guest", "Kamla");
    pickTable("T2");
    fireEvent.click(screen.getByRole("button", { name: "Pin guest" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("not wheelchair accessible");
  });

  it("lists a pin with the table label, and the chip shows the pin icon", () => {
    const withPin: EventView = {
      ...event,
      constraints: [{ id: "c1", kind: "PIN", guestIds: ["g001"], tableId: "t01", createdAt: "x" }],
    };
    const { container } = render(<ConstraintsPanel event={withPin} onChanged={() => {}} />);
    expect(screen.getByText(/Pinned: Kamla Devi \(Dadi\) → T1/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Remove pin/ })).toBeInTheDocument();
    cleanup();
    const { container: chart } = render(
      <SeatingChart event={withPin} solve={solve({ t01: ["g001", "g002"], t02: ["g003"] })} />,
    );
    const chip = chart.querySelector('[data-pinned="true"]');
    expect(chip).not.toBeNull();
    expect(chip).toHaveTextContent("Kamla Devi (Dadi)");
    expect(within(chip as HTMLElement).getByLabelText("pinned")).toBeInTheDocument();
    expect(container).toBeTruthy();
  });

  it("scoreboard shows pins kept when present", () => {
    render(<Scoreboard event={event} solve={solve({ t01: ["g001"] }, { pinsKept: 1 })} />);
    expect(screen.getByTestId("tile-pins")).toHaveTextContent("1");
  });
});

describe("guests section: add and remove through rsvp", () => {
  beforeEach(() => {
    for (const f of Object.values(m)) f.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const withRule: EventView = {
    ...event,
    constraints: [{ id: "c9", kind: "APART", guestIds: ["g002", "g003"], createdAt: "x" }],
  };

  it("adds a guest from the Add guests form and reports it", async () => {
    m.rsvp.mockResolvedValue({
      guestCount: 4,
      summary: event.guestSummary,
      added: [{ id: "g004", name: "Meera Joshi", household: "Joshi", group: "Bride family", tags: [] }],
      removed: [],
      removedConstraints: [],
    });
    const onChanged = vi.fn();
    render(<GuestsSection event={withRule} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: "Add guests" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Meera Joshi" } });
    fireEvent.change(screen.getByLabelText("Household (family)"), { target: { value: "Joshi" } });
    fireEvent.change(screen.getByLabelText("Group"), { target: { value: "Bride family" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to guest list" }));
    await waitFor(() => expect(screen.getByTestId("rsvp-result")).toHaveTextContent("1 added, 0 removed"));
    const call = m.rsvp.mock.calls[0];
    expect(call[2].remove).toEqual([]);
    expect(call[2].add[0]).toMatchObject({ name: "Meera Joshi", household: "Joshi", group: "Bride family" });
    expect(onChanged).toHaveBeenCalled();
  });

  it("removes one guest with a per-row Remove after confirming, and lists the rules removed with them", async () => {
    m.rsvp.mockResolvedValue({
      guestCount: 2,
      summary: event.guestSummary,
      added: [],
      removed: ["g003"],
      removedConstraints: ["c9"],
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const onChanged = vi.fn();
    render(<GuestsSection event={withRule} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove Neel Verma" }));
    expect(confirm).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByTestId("rsvp-result")).toHaveTextContent("0 added, 1 removed"));
    expect(screen.getByTestId("rsvp-result")).toHaveTextContent("Keep apart: Ramesh Mama ↔ Neel Verma");
    expect(m.rsvp.mock.calls[0][2]).toEqual({ add: [], remove: ["g003"] });
    expect(onChanged).toHaveBeenCalled();
  });

  it("does nothing when the confirmation is declined", () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<GuestsSection event={event} onChanged={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove Neel Verma" }));
    expect(m.rsvp).not.toHaveBeenCalled();
  });

  it("removes several guests with Remove selected", async () => {
    m.rsvp.mockResolvedValue({ guestCount: 1, summary: event.guestSummary, added: [], removed: ["g002", "g003"], removedConstraints: [] });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<GuestsSection event={event} onChanged={() => {}} />);
    expect(screen.getByRole("button", { name: "Remove selected (0)" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Ramesh Mama" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Neel Verma" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove selected (2)" }));
    await waitFor(() => expect(m.rsvp).toHaveBeenCalled());
    expect(m.rsvp.mock.calls[0][2]).toEqual({ add: [], remove: ["g002", "g003"] });
    await waitFor(() => expect(screen.getByTestId("rsvp-result")).toHaveTextContent("0 added, 2 removed"));
  });

  it("accepts pasted CSV rows", async () => {
    m.rsvp.mockResolvedValue({ guestCount: 5, summary: event.guestSummary, added: [], removed: [], removedConstraints: [] });
    render(<GuestsSection event={event} onChanged={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Add guests" }));
    fireEvent.click(screen.getByRole("button", { name: "Paste CSV rows" }));
    fireEvent.change(screen.getByLabelText(/CSV rows/), {
      target: { value: "name,household,group,tags\nArun Joshi,Joshi,Bride family,elder\nMeera Joshi,Joshi,Bride family," },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add to guest list" }));
    await waitFor(() => expect(m.rsvp).toHaveBeenCalled());
    const add = m.rsvp.mock.calls[0][2].add;
    expect(add).toHaveLength(2);
    expect(add[0]).toMatchObject({ name: "Arun Joshi", tags: ["elder"], elder: true });
  });

  it("shows a server error inline", async () => {
    m.rsvp.mockRejectedValue(new Error("5 guests for 4 seats"));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<GuestsSection event={event} onChanged={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove Neel Verma" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("5 guests for 4 seats");
  });

  it("highlights moved and new chips in the seating plan", () => {
    const withNew: EventView = {
      ...event,
      guests: [...event.guests, { id: "g004", name: "Meera Joshi", household: null, group: null, tags: [] }],
    };
    const { container } = render(
      <SeatingChart
        event={withNew}
        solve={solve({ t01: ["g001", "g004"], t02: ["g002", "g003"] })}
        highlight={{ moved: new Set(["g002"]), added: new Set(["g004"]) }}
      />,
    );
    expect(container.querySelector('[data-status="new"]')).toHaveTextContent("Meera Joshi");
    expect(container.querySelector('[data-status="new"]')).toHaveTextContent("new");
    expect(container.querySelector('[data-status="moved"]')).toHaveTextContent("Ramesh Mama");
    expect(container.querySelectorAll("[data-status]")).toHaveLength(2);
  });
});
