import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { ApiError, createHttpClient } from "../api/client";
import type { EventView, SolveView } from "../api/types";
import App from "../App";
import { addStoredEvent, setToken } from "../lib/storage";
import { t22Solve } from "../test/t22Fixtures";
import EventPage from "./EventPage";
import ViewPage from "./ViewPage";

vi.mock("../api", async () => {
  const { ApiError } = await import("../api/client");
  return {
    api: {
      getEvent: vi.fn(),
      getSolve: vi.fn(),
      startSolve: vi.fn(),
      evaluatePlan: vi.fn(),
      shareEvent: vi.fn(),
      getLatestSolve: vi.fn(),
    },
    ApiError,
    API_MODE: "http",
  };
});

const m = api as unknown as Record<string, ReturnType<typeof vi.fn>>;

const event: EventView = {
  eventId: "evT26",
  name: "T26 wedding",
  createdAt: "2026-12-19T00:00:00Z",
  tables: [
    { id: "t01", label: "T1", capacity: 2, warmth: "warm", accessible: true },
    { id: "t02", label: "T2", capacity: 4, warmth: "neutral", accessible: false },
    { id: "t03", label: "T3", capacity: 4, warmth: "neutral", accessible: false },
  ],
  guests: [
    { id: "g001", name: "Kamla Devi", household: "Sharma", group: "Bride", tags: ["elder"] },
    { id: "g002", name: "Ramesh Mama", household: "Sharma", group: "Bride", tags: [] },
    { id: "g003", name: "Neel Verma", household: null, group: "Groom", tags: [] },
    { id: "g004", name: "Asha Pinned", household: null, group: null, tags: [] },
  ],
  guestSummary: { guests: 4, households: 1, groups: 2, elders: 1, wheelchair: 0 },
  constraints: [{ id: "c1", kind: "PIN", guestIds: ["g004"], tableId: "t03", createdAt: "2026-12-19T00:00:00Z" }],
  latestSolve: null,
};
const plan = t22Solve("r1", { t01: ["g001", "g002"], t02: ["g003"], t03: ["g004"] });
const planned: EventView = { ...event, latestSolve: plan };

const evalOk = { metrics: plan.result!.metrics, score: 9, violations: [] };

function chip(name: string): HTMLElement {
  return within(screen.getByTestId("seating-chart")).getByText(name).closest("li") as HTMLElement;
}
function card(label: string): HTMLElement {
  return screen.getByLabelText(`Table ${label}`);
}
function drag(name: string, id: string, to: string) {
  const dataTransfer = { setData: vi.fn(), getData: () => id, effectAllowed: "", dropEffect: "" };
  fireEvent.dragStart(chip(name), { dataTransfer });
  fireEvent.dragOver(card(to), { dataTransfer });
  fireEvent.drop(card(to), { dataTransfer });
}
async function openEdit() {
  m.getEvent.mockResolvedValue(planned);
  render(<EventPage eventId="evT26" section="plan" />);
  fireEvent.click(await screen.findByRole("button", { name: /Edit seating/ }));
}
const sleep = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = "";
  for (const f of Object.values(m)) f.mockReset();
  m.evaluatePlan.mockResolvedValue(evalOk);
  setToken("evT26", "tok");
  addStoredEvent({ eventId: "evT26", name: "T26 wedding", createdAt: "2026-12-19T00:00:00Z" });
});
afterEach(() => cleanup());

describe("F6 edit seating", () => {
  it("moves a whole household on drop and calls evaluate once after the debounce", async () => {
    await openEdit();
    expect(screen.getByText(/whole household/)).toBeInTheDocument();
    drag("Kamla Devi", "g001", "T2");
    expect(within(card("T2")).getByText("Kamla Devi")).toBeInTheDocument();
    expect(within(card("T2")).getByText("Ramesh Mama")).toBeInTheDocument();
    expect(within(card("T1")).queryByText("Kamla Devi")).toBeNull();
    drag("Neel Verma", "g003", "T3");
    expect(m.evaluatePlan).not.toHaveBeenCalled();
    await waitFor(() => expect(m.evaluatePlan).toHaveBeenCalledTimes(1));
    await sleep(450);
    expect(m.evaluatePlan).toHaveBeenCalledTimes(1);
    expect(m.evaluatePlan).toHaveBeenCalledWith("evT26", "tok", { g001: "t02", g002: "t02", g003: "t03", g004: "t03" });
  });

  it("shows the live score, a red outline and a red count when a table is over capacity", async () => {
    m.evaluatePlan.mockResolvedValue({
      metrics: { ...plan.result!.metrics },
      score: 1,
      violations: [{ code: "CAPACITY", tableId: "t01", guestIds: ["g001", "g002", "g003"], message: "Table T1 has 3 guests for 2 seats" }],
    });
    await openEdit();
    drag("Neel Verma", "g003", "T1");
    expect(within(card("T1")).getByText("3/2")).toHaveClass("sc-table-count-over");
    await waitFor(() => expect(card("T1")).toHaveClass("sc-table-violation"));
    expect(screen.getByTestId("tile-broken")).toHaveTextContent("1");
    expect(screen.getByTestId("tile-runs")).toHaveTextContent("Your edited seating");
  });

  it("does not move pinned guests and shows a lock", async () => {
    await openEdit();
    const pinned = chip("Asha Pinned");
    expect(pinned).toHaveAttribute("data-locked", "true");
    expect(pinned).toHaveAttribute("draggable", "false");
    expect(within(pinned).getByLabelText(/locked/)).toBeInTheDocument();
    drag("Asha Pinned", "g004", "T1");
    expect(within(card("T3")).getByText("Asha Pinned")).toBeInTheDocument();
    expect(screen.getByText(/is pinned/)).toBeInTheDocument();
    await sleep(400);
    expect(m.evaluatePlan).not.toHaveBeenCalled();
  });

  it("moves a guest from the keyboard through the table picker", async () => {
    await openEdit();
    const neel = chip("Neel Verma");
    expect(neel).toHaveAttribute("tabindex", "0");
    fireEvent.keyDown(neel, { key: "Enter" });
    const picker = await screen.findByRole("combobox", { name: /Move Neel Verma/ });
    fireEvent.click(picker);
    fireEvent.click(await screen.findByRole("option", { name: /T3/ }));
    expect(within(card("T3")).getByText("Neel Verma")).toBeInTheDocument();
    await waitFor(() => expect(m.evaluatePlan).toHaveBeenCalledTimes(1));
  });

  it("saves a manual plan and shows Manual edit instead of seed chips", async () => {
    const manual: SolveView = {
      ...plan,
      runId: "r2",
      result: { ...plan.result!, bestSeed: null, source: "manual", candidates: [], assignment: { t01: ["g001", "g002"], t02: [], t03: ["g003", "g004"] } },
    };
    m.startSolve.mockResolvedValue(manual);
    await openEdit();
    drag("Neel Verma", "g003", "T3");
    fireEvent.click(screen.getByRole("button", { name: "Save plan" }));
    await waitFor(() =>
      expect(m.startSolve).toHaveBeenCalledWith("evT26", { manualAssignment: { g001: "t01", g002: "t01", g003: "t03", g004: "t03" } }),
    );
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save plan" })).toBeNull());
    expect(screen.getByTestId("tile-runs")).toHaveTextContent("Your edited seating");
    expect(screen.getByTestId("solve-panel")).toHaveTextContent("Your edited seating");
    expect(screen.queryByText(/attempt 1/)).toBeNull();
    expect(within(card("T3")).getByText("Neel Verma")).toBeInTheDocument();
  });

  it("discards and undoes", async () => {
    await openEdit();
    drag("Neel Verma", "g003", "T3");
    drag("Kamla Devi", "g001", "T2");
    fireEvent.click(screen.getByRole("button", { name: /Undo last move/ }));
    expect(within(card("T1")).getByText("Kamla Devi")).toBeInTheDocument();
    expect(within(card("T3")).getByText("Neel Verma")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(within(card("T2")).getByText("Neel Verma")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save plan" })).toBeNull();
    expect(m.startSolve).not.toHaveBeenCalled();
  });
});

describe("F4 share", () => {
  const writeText = vi.fn();
  beforeEach(() => {
    writeText.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  });

  it("creates a link and copies <origin>/#/v/<id>?t=<token>", async () => {
    m.getEvent.mockResolvedValue(planned);
    m.shareEvent.mockResolvedValue({ viewToken: "VT123" });
    render(<EventPage eventId="evT26" section="plan" />);
    expect(await screen.findByTestId("nav-plan")).toHaveAttribute("aria-current", "page");
    expect(screen.queryByTestId("nav-share")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: /Share link/ }));
    expect(screen.getByText(/Anyone with this link can view the seating plan, not edit it\. Creating a new link turns off the old one\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Create share link/ }));
    const link = `${window.location.origin}/#/v/evT26?t=VT123`;
    expect(await screen.findByTestId("share-url")).toHaveTextContent(link);
    expect(m.shareEvent).toHaveBeenCalledWith("evT26", "tok");
    fireEvent.click(screen.getByRole("button", { name: /Copy link/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(link));
    expect(await screen.findByText("Link copied.")).toBeInTheDocument();
  });
});

describe("F4 view page", () => {
  it("is read-only: hall, scoreboard, plan and export, with no edit controls, sidebar list or stored token", async () => {
    window.localStorage.clear();
    m.getEvent.mockResolvedValue(planned);
    m.getLatestSolve.mockResolvedValue(plan);
    render(<ViewPage eventId="evT26" token="VT123" />);
    expect(await screen.findByRole("heading", { name: "T26 wedding" })).toBeInTheDocument();
    expect(m.getEvent).toHaveBeenCalledWith("evT26", { viewToken: "VT123" });
    expect(m.getLatestSolve).toHaveBeenCalledWith("evT26", { viewToken: "VT123" });
    expect(screen.getByTestId("scoreboard")).toBeInTheDocument();
    expect(screen.getByTestId("seating-chart")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Download CSV/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Print table cards/ })).toBeInTheDocument();
    for (const name of [/Edit seating/, /Save plan/, /Find seating plan/, /Delete event/, /Create share link/]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.queryByTestId("shell-events")).toBeNull();
    expect(within(screen.getByTestId("seating-chart")).getByText("Neel Verma").closest("li")).not.toHaveAttribute("draggable");
    expect(window.localStorage.length).toBe(0);
  });

  it("says the link is no longer valid on 401", async () => {
    m.getEvent.mockRejectedValue(new ApiError("UNAUTHORIZED", "nope", 401));
    render(<ViewPage eventId="evT26" token="OLD" />);
    expect(await screen.findByText("This link is no longer valid.")).toBeInTheDocument();
  });

  it("is routed from #/v/<id>?t=<token>", async () => {
    m.getEvent.mockResolvedValue(planned);
    m.getLatestSolve.mockResolvedValue(plan);
    window.location.hash = "#/v/evT26?t=VT9";
    render(<App />);
    expect(await screen.findByTestId("view-page")).toBeInTheDocument();
    expect(m.getEvent).toHaveBeenCalledWith("evT26", { viewToken: "VT9" });
  });
});

describe("http client view token", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends x-view-token (and no edit token) when given a view token", async () => {
    const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
      void url;
      void init;
      return new Response(JSON.stringify({ solve: null }), { status: 200, headers: { "content-type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = createHttpClient("https://x.test", () => "edit-tok", () => {});
    await client.getLatestSolve!("ev1", { viewToken: "VT" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://x.test/events/ev1/solves/latest");
    const headers = (init as RequestInit).headers as Record<string, string>;
    expect(headers["x-view-token"]).toBe("VT");
    expect(headers["x-edit-token"]).toBeUndefined();
  });
});
