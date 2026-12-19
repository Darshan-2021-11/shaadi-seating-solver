import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "../api";
import type { EventView } from "../api/types";
import ConstraintsPanel from "./ConstraintsPanel";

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
  return { api: { addConstraint: vi.fn() }, ApiError };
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
  guests: [
    { id: "g004", name: "Suresh Mama", household: "Suresh Sharma family", group: "Bride family", tags: [] },
    { id: "g001", name: "Ramesh Mama", household: "Ramesh Sharma family", group: "Bride family", tags: [] },
    { id: "g010", name: "Pinky Sharma", household: null, group: "Bride family", tags: [] },
  ],
  guestSummary: { guests: 3, households: 3, groups: 1, elders: 0, wheelchair: 0 },
};

describe("ConstraintsPanel", () => {
  afterEach(() => cleanup());

  beforeEach(() => {
    vi.mocked(api.addConstraint).mockReset();
  });

  it("asks to import guests first when there are none", () => {
    render(<ConstraintsPanel event={baseEvent} onChanged={() => {}} />);
    expect(screen.getByText("Import guests first.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add rule" })).toBeNull();
  });

  it("enables Add rule only when two different guests are chosen", () => {
    render(<ConstraintsPanel event={withGuests} onChanged={() => {}} />);
    const button = screen.getByRole("button", { name: "Add rule" });
    const selA = screen.getByLabelText("Guest A") as HTMLSelectElement;
    const selB = screen.getByLabelText("Guest B") as HTMLSelectElement;
    expect([...selA.options].map((o) => o.textContent)).toEqual([
      "Choose a guest",
      "Pinky Sharma · no household",
      "Ramesh Mama · Ramesh Sharma family",
      "Suresh Mama · Suresh Sharma family",
    ]);
    expect(screen.getByLabelText("Keep apart")).toBeChecked();
    expect(button).toBeDisabled();
    fireEvent.change(selA, { target: { value: "g001" } });
    expect(button).toBeDisabled();
    fireEvent.change(selB, { target: { value: "g001" } });
    expect(button).toBeDisabled();
    fireEvent.change(selB, { target: { value: "g004" } });
    expect(button).toBeEnabled();
  });

  it("lists an existing APART rule with guest names", () => {
    const event: EventView = {
      ...withGuests,
      constraints: [{ id: "c_1", kind: "APART", guestIds: ["g001", "g004"], createdAt: "2026-12-19T00:01:00Z" }],
    };
    render(<ConstraintsPanel event={event} onChanged={() => {}} />);
    expect(screen.getByText(/Keep apart: Ramesh Mama ↔ Suresh Mama/)).toBeInTheDocument();
  });

  it("shows the ApiError message in an alert", async () => {
    vi.mocked(api.addConstraint).mockRejectedValue(
      new ApiError("DUPLICATE_CONSTRAINT", "A APART rule for g001 and g004 already exists", 409),
    );
    const onChanged = vi.fn();
    render(<ConstraintsPanel event={withGuests} onChanged={onChanged} />);
    fireEvent.change(screen.getByLabelText("Guest A"), { target: { value: "g001" } });
    fireEvent.change(screen.getByLabelText("Guest B"), { target: { value: "g004" } });
    fireEvent.click(screen.getByRole("button", { name: "Add rule" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A APART rule for g001 and g004 already exists");
    expect(api.addConstraint).toHaveBeenCalledWith("ev1", { kind: "APART", guestIds: ["g001", "g004"] });
    expect(onChanged).not.toHaveBeenCalled();
  });
});
