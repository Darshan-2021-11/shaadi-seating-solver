import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import type { EventView } from "../api/types";
import { setDemoMode } from "../lib/demoMode";
import RulesInWords from "./RulesInWords";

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
  return { api: { addConstraint: vi.fn(), parseRules: vi.fn(), pinGuest: vi.fn() }, ApiError };
});

const parseRules = vi.mocked(api.parseRules!);
const addConstraint = vi.mocked(api.addConstraint);
const pinGuest = vi.mocked(api.pinGuest!);

const event: EventView = {
  eventId: "ev1",
  name: "Wedding",
  createdAt: "2026-12-19T00:00:00Z",
  tables: [],
  guests: [],
  guestSummary: null,
  constraints: [],
  latestSolve: null,
  features: { aiRules: true },
};

const two = {
  proposals: [
    { kind: "APART" as const, guestIds: ["g1", "g2"], tableId: null, summary: "Keep apart: Ramesh Mama and Suresh Mama" },
    { kind: "TOGETHER" as const, guestIds: ["g3", "g4"], tableId: null, summary: "Keep together: Dadi and Kamla Bua" },
  ],
  unmatched: ["Seat Bholu somewhere"],
};

function understand(text = "some rules") {
  fireEvent.change(screen.getByLabelText("Describe rules in your words"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: "Understand" }));
}

async function apiError(code: string, status: number): Promise<Error> {
  const { ApiError } = await import("../api");
  return new ApiError(code, "boom", status);
}

describe("RulesInWords", () => {
  beforeEach(() => {
    parseRules.mockReset();
    addConstraint.mockReset();
    pinGuest.mockReset();
    setDemoMode(false);
    delete (window as unknown as Record<string, unknown>).SpeechRecognition;
    delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition;
  });
  afterEach(() => cleanup());

  it("shows proposals and unmatched phrases after parsing", async () => {
    parseRules.mockResolvedValue(two);
    render(<RulesInWords event={event} onChanged={() => {}} />);
    understand();
    expect(await screen.findByText(/Keep apart: Ramesh Mama and Suresh Mama/)).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    screen.getAllByRole("checkbox").forEach((c) => expect(c).toBeChecked());
    expect(screen.getByText(/Couldn't match: Seat Bholu somewhere/)).toBeInTheDocument();
    expect(parseRules).toHaveBeenCalledWith("ev1", "", "some rules");
  });

  it("adds only the checked proposals and refreshes", async () => {
    parseRules.mockResolvedValue(two);
    addConstraint.mockResolvedValue({ id: "c1", kind: "TOGETHER", guestIds: ["g3", "g4"], createdAt: "" });
    const onChanged = vi.fn();
    render(<RulesInWords event={event} onChanged={onChanged} />);
    understand();
    await screen.findByText(/Keep apart/);
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Add selected" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(addConstraint).toHaveBeenCalledTimes(1);
    expect(addConstraint).toHaveBeenCalledWith("ev1", { kind: "TOGETHER", guestIds: ["g3", "g4"] });
    expect(screen.getByText("Added")).toBeInTheDocument();
  });

  it("uses pinGuest for PIN proposals and shows per-row errors", async () => {
    parseRules.mockResolvedValue({
      proposals: [{ kind: "PIN", guestIds: ["g1"], tableId: "t3", summary: "Pin: Dadi to table T3" }],
      unmatched: [],
    });
    pinGuest.mockRejectedValue(new Error("Table is draughty"));
    render(<RulesInWords event={event} onChanged={() => {}} />);
    understand();
    await screen.findByText(/Pin: Dadi/);
    fireEvent.click(screen.getByRole("button", { name: "Add selected" }));
    expect(await screen.findByText("Table is draughty")).toBeInTheDocument();
    expect(pinGuest).toHaveBeenCalledWith("ev1", "", "g1", "t3");
  });

  it("shows a friendly message on 503 AI_UNAVAILABLE and keeps the form usable", async () => {
    parseRules.mockRejectedValue(await apiError("AI_UNAVAILABLE", 503));
    render(<RulesInWords event={event} onChanged={() => {}} />);
    understand();
    expect(
      await screen.findByText("The AI helper is unavailable right now — add rules with the pickers below."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Describe rules in your words")).not.toBeDisabled();
  });

  it("shows the parse-failed message on 502", async () => {
    parseRules.mockRejectedValue(await apiError("PARSE_FAILED", 502));
    render(<RulesInWords event={event} onChanged={() => {}} />);
    understand();
    expect(await screen.findByText(/Couldn't understand that/)).toBeInTheDocument();
  });

  it("hides the mic without SpeechRecognition", () => {
    render(<RulesInWords event={event} onChanged={() => {}} />);
    expect(screen.queryByRole("button", { name: /speak your rules/i })).toBeNull();
  });

  it("shows the mic and toggles listening when SpeechRecognition exists", () => {
    const inst: Record<string, unknown> = { start: vi.fn(), stop: vi.fn() };
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition = function () {
      return inst;
    };
    render(<RulesInWords event={event} onChanged={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Speak your rules" }));
    expect(inst.start).toHaveBeenCalled();
    expect(inst.lang).toBe("en-IN");
    expect(inst.interimResults).toBe(true);
    expect(screen.getByText("Listening…")).toBeInTheDocument();
    const onresult = inst.onresult as (e: unknown) => void;
    act(() => onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: "keep A apart from B" } }] }));
    expect(screen.getByLabelText("Describe rules in your words")).toHaveValue("keep A apart from B");
    fireEvent.click(screen.getByRole("button", { name: "Stop listening" }));
    expect(inst.stop).toHaveBeenCalled();
  });

  it("shows the Bedrock caption only in demo mode", () => {
    const { unmount } = render(<RulesInWords event={event} onChanged={() => {}} />);
    expect(screen.queryByText("Parsed by Amazon Bedrock")).toBeNull();
    unmount();
    setDemoMode(true);
    render(<RulesInWords event={event} onChanged={() => {}} />);
    expect(screen.getByText("Parsed by Amazon Bedrock")).toBeInTheDocument();
  });
});
