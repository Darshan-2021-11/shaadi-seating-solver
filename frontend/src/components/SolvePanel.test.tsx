import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import type { EventView, SolveView } from "../api/types";
import { setDemoMode } from "../lib/demoMode";
import SolvePanel from "./SolvePanel";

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
  return { api: { startSolve: vi.fn(), getSolve: vi.fn() }, ApiError };
});

const baseEvent: EventView = {
  eventId: "ev1",
  name: "Sharma-Verma Wedding",
  createdAt: "2026-12-19T00:00:00Z",
  tables: [],
  guests: [],
  guestSummary: null,
  constraints: [],
  latestSolve: null,
};

const withGuests: EventView = {
  ...baseEvent,
  guests: [{ id: "g001", name: "Ramesh Mama", household: null, group: "Bride family", tags: [] }],
  guestSummary: { guests: 1, households: 1, groups: 1, elders: 0, wheelchair: 0 },
};

const ARN = "arn:aws:states:ap-south-1:000000000000:execution:fake-solve:r20261219T043500Z-3fa9c1";

const running: SolveView = {
  runId: "r20261219T043500Z-3fa9c1",
  status: "RUNNING",
  startedAt: "2026-12-19T04:35:00Z",
  finishedAt: null,
  executionArn: ARN,
  consoleUrl: "https://ap-south-1.console.aws.amazon.com/states/home?region=ap-south-1#/v2/executions/details/" + ARN,
  result: null,
  error: null,
};

const failed: SolveView = {
  ...running,
  status: "FAILED",
  finishedAt: "2026-12-19T04:35:03Z",
  error: { code: "SOLVER_FAILED", message: "The solver crashed" },
};

/** Controlled parent so onSolveChange flows back into the solve prop. */
function Harness({ event }: { event: EventView }) {
  const [solve, setSolve] = useState<SolveView | null>(null);
  return <SolvePanel event={event} solve={solve} onSolveChange={setSolve} />;
}


describe("SolvePanel", () => {
  beforeEach(() => {
    setDemoMode(true);
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-19T04:35:00Z"));
    vi.mocked(api.startSolve).mockReset();
    vi.mocked(api.getSolve).mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("disables the button when there are no guests", () => {
    render(<SolvePanel event={baseEvent} solve={null} onSolveChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Find seating plan" })).toBeDisabled();
  });

  it("hides the AWS wording and the console link when demo mode is off", async () => {
    setDemoMode(false);
    vi.mocked(api.startSolve).mockResolvedValue(running);
    vi.mocked(api.getSolve).mockResolvedValue(running);
    render(<Harness event={withGuests} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Find seating plan" }));
    });
    expect(screen.getByText(/Finding the best seating for your guests… \d+s/)).toBeInTheDocument();
    expect(screen.queryByText(/Step Functions/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Open execution in AWS console" })).toBeNull();
  });

  it("shows the running text and the console link after a click", async () => {
    vi.mocked(api.startSolve).mockResolvedValue(running);
    vi.mocked(api.getSolve).mockResolvedValue(running);
    render(<Harness event={withGuests} />);
    const button = screen.getByRole("button", { name: "Find seating plan" });
    expect(button).toBeEnabled();
    await act(async () => {
      fireEvent.click(button);
    });
    expect(api.startSolve).toHaveBeenCalledWith("ev1");
    expect(screen.getByText(/Running 4 solvers in parallel on AWS Step Functions… \d+s/)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "Open execution in AWS console" });
    expect(link).toHaveAttribute("href", running.consoleUrl);
    expect(link).toHaveAttribute("target", "_blank");
    expect(screen.getByRole("button", { name: "Find seating plan" })).toBeDisabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(api.getSolve).toHaveBeenCalledWith("ev1", running.runId);
  });

  it("shows an alert when the poll returns FAILED", async () => {
    vi.mocked(api.startSolve).mockResolvedValue(running);
    vi.mocked(api.getSolve).mockResolvedValue(failed);
    render(<Harness event={withGuests} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Find seating plan" }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(screen.getByRole("alert")).toHaveTextContent("The solver crashed");
    const calls = vi.mocked(api.getSolve).mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(vi.mocked(api.getSolve).mock.calls.length).toBe(calls);
  });

  it("shows an alert when startSolve fails", async () => {
    const { ApiError } = await import("../api");
    vi.mocked(api.startSolve).mockRejectedValue(new ApiError("GUESTS_NOT_IMPORTED", "Import guests before solving.", 409));
    render(<Harness event={withGuests} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Find seating plan" }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Import guests before solving.");
  });
});
