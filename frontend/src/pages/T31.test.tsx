import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { ApiError } from "../api/client";
import { setDemoMode } from "../lib/demoMode";
import type { EventView } from "../api/types";
import { setToken } from "../lib/storage";
import { t22Event, t22Solve } from "../test/t22Fixtures";
import CreatePage from "./CreatePage";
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
      evaluatePlan: vi.fn(),
      createEvent: vi.fn(),
    },
    ApiError,
    API_MODE: "http",
    apiRegion: () => "ap-south-1",
  };
});

const m = api as unknown as Record<string, ReturnType<typeof vi.fn>>;
const plan = {
  ...t22Solve("r1", { t01: ["g001", "g002"], t02: ["g003"] }),
  executionArn: "arn:aws:states:ap-south-1:123:execution:x",
  consoleUrl: "https://console.aws.amazon.com/states/home#/executions/x",
};
const base: EventView = { ...t22Event, latestSolve: plan };
const pinned: EventView = { ...base, constraints: [{ id: "c1", kind: "PIN" as const, guestIds: ["g003"], tableId: "t02", createdAt: "x" }] };

beforeEach(() => {
  window.localStorage.clear();
  setDemoMode(false);
  for (const f of Object.values(m)) f.mockReset();
  setToken("evT22", "tok");
});
afterEach(() => cleanup());

async function open(section: "hall" | "guests" | "rules" | "plan", ev: EventView = base) {
  m.getEvent.mockResolvedValue(ev);
  const view = render(<EventPage eventId="evT22" section={section} />);
  await screen.findByRole("heading", { level: 2, name: "T22 wedding" });
  return view;
}

describe("pin from the seating plan", () => {
  it("pins a guest at the table they sit at, without the recalculate popup", async () => {
    await open("plan");
    m.pinGuest.mockResolvedValue({ id: "c2", kind: "PIN", guestIds: ["g003"], tableId: "t02" });
    m.getEvent.mockResolvedValue(pinned);
    fireEvent.click(screen.getByRole("button", { name: "Pin Neel Verma to table T2" }));
    await waitFor(() => expect(m.pinGuest).toHaveBeenCalledWith("evT22", "tok", "g003", "t02"));
    await waitFor(() => expect(m.getEvent).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("button", { name: "Unpin Neel Verma" })).toBeInTheDocument();
    expect(screen.queryByTestId("reseat-banner")).toBeNull();
    expect(screen.getByTestId("nav-plan")).not.toHaveTextContent("Out of date");
  });

  it("unpins through deleteConstraint, without the recalculate popup", async () => {
    await open("plan", pinned);
    m.deleteConstraint.mockResolvedValue({ deleted: "c1" });
    m.getEvent.mockResolvedValue(base);
    fireEvent.click(screen.getByRole("button", { name: "Unpin Neel Verma" }));
    await waitFor(() => expect(m.deleteConstraint).toHaveBeenCalledWith("evT22", "c1"));
    expect(await screen.findByRole("button", { name: "Pin Neel Verma to table T2" })).toBeInTheDocument();
    expect(screen.queryByTestId("reseat-banner")).toBeNull();
  });

  it("shows the server message as a toast on 422", async () => {
    await open("plan");
    m.pinGuest.mockRejectedValue(
      new ApiError("INVALID_CONSTRAINT", "Kamla Devi (Dadi) uses a wheelchair, and table T2 is not wheelchair accessible", 422),
    );
    fireEvent.click(screen.getByRole("button", { name: "Pin Kamla Devi (Dadi) to table T1" }));
    expect(await screen.findByTestId("pin-toast")).toHaveTextContent("not wheelchair accessible");
    expect(screen.queryByTestId("reseat-banner")).toBeNull();
  });

  it("in Edit seating, dropping a guest offers Pin here, which saves the plan then pins", async () => {
    await open("plan");
    fireEvent.click(screen.getByRole("button", { name: "Edit seating" }));
    const chip = document.querySelector('[data-guest-id="g003"]') as HTMLElement;
    const t1 = document.querySelector('[data-table-id="t01"]') as HTMLElement;
    fireEvent.drop(t1, { dataTransfer: { getData: () => "g003" } });
    expect(chip).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pin Neel Verma to table T1" })).toBeDisabled();
    m.startSolve.mockResolvedValue(t22Solve("r2", { t01: ["g001", "g002", "g003"], t02: [] }));
    m.pinGuest.mockResolvedValue({ id: "c2", kind: "PIN", guestIds: ["g003"], tableId: "t01" });
    fireEvent.click(screen.getByRole("button", { name: "Pin here" }));
    await waitFor(() => expect(m.startSolve).toHaveBeenCalled());
    await waitFor(() => expect(m.pinGuest).toHaveBeenCalledWith("evT22", "tok", "g003", "t01"));
  });
});

describe("rules tab", () => {
  it("has no pin builder but lists pins with a remove button", async () => {
    await open("rules", pinned);
    expect(screen.queryByLabelText("Pin to table")).toBeNull();
    expect(screen.getByText(/Keep apart/)).toBeInTheDocument();
    expect(screen.getByText(/Keep together/)).toBeInTheDocument();
    expect(screen.getByText("Pin guests from the seating plan.")).toBeInTheDocument();
    expect(screen.getByText(/Pinned: Neel Verma → T2/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove pin Neel Verma" })).toBeInTheDocument();
  });
});

describe("plan toolbar", () => {
  it("sits inside the plan grid container, above the grid", async () => {
    await open("plan");
    const container = screen.getByTestId("plan-grid");
    const bar = within(container).getByTestId("plan-edit-bar");
    expect(within(bar).getByRole("button", { name: "Edit seating" })).toBeInTheDocument();
    expect(container.querySelector(".sc-grid")).not.toBeNull();
    expect(bar.compareDocumentPosition(container.querySelector(".sc-grid") as Element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(bar).getByRole("button", { name: "Edit seating" }));
    for (const name of ["Save plan", "Discard", "Undo last move"]) {
      expect(within(screen.getByTestId("plan-grid")).getByRole("button", { name })).toBeInTheDocument();
    }
  });
});

describe("AWS wording is demo-only", () => {
  const AWS = /lambda|step functions|dynamodb|api gateway|execution|bedrock|\baws\b|amazon/i;

  it("shows the console link only in demo mode", async () => {
    const view = await open("plan");
    expect(screen.queryByRole("link", { name: /console/i })).toBeNull();
    view.unmount();
    setDemoMode(true);
    await open("plan");
    expect(screen.getByRole("link", { name: "Open execution in AWS console" })).toHaveAttribute("href", plan.consoleUrl);
  });

  it("no AWS or tech wording in the main pages in normal mode", async () => {
    for (const section of ["hall", "guests", "rules", "plan"] as const) {
      const view = await open(section, pinned);
      expect(document.body.textContent ?? "").not.toMatch(AWS);
      view.unmount();
    }
    render(<CreatePage />);
    expect(document.body.textContent ?? "").not.toMatch(AWS);
  });
});
