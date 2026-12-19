import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  return { api: { addConstraint: vi.fn(), deleteConstraint: vi.fn() }, ApiError };
});

const deleteConstraint = (api as unknown as { deleteConstraint: ReturnType<typeof vi.fn> }).deleteConstraint;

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

function pick(label: string, name: string) {
  const input = screen.getByLabelText(label);
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: name } });
  fireEvent.click(screen.getByRole("option", { name: new RegExp(name) }));
}

describe("ConstraintsPanel", () => {
  afterEach(() => cleanup());

  beforeEach(() => {
    vi.mocked(api.addConstraint).mockReset();
    vi.mocked(deleteConstraint).mockReset();
  });

  it("asks to import guests first when there are none", () => {
    render(<ConstraintsPanel event={baseEvent} onChanged={() => {}} />);
    expect(screen.getByText("Import guests first.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add rule" })).toBeNull();
  });

  it("enables Add rule only when two different guests are chosen", () => {
    render(<ConstraintsPanel event={withGuests} onChanged={() => {}} />);
    const button = screen.getByRole("button", { name: "Add rule" });
    fireEvent.focus(screen.getByLabelText("Guest A"));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Pinky Sharma",
      "Ramesh MamaRamesh Sharma family",
      "Suresh MamaSuresh Sharma family",
    ]);
    fireEvent.keyDown(screen.getByLabelText("Guest A"), { key: "Escape" });
    expect(screen.getByLabelText("Keep apart")).toBeChecked();
    expect(button).toBeDisabled();
    pick("Guest A", "Ramesh");
    expect(button).toBeDisabled();
    pick("Guest B", "Ramesh");
    expect(button).toBeDisabled();
    pick("Guest B", "Suresh");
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
    pick("Guest A", "Ramesh");
    pick("Guest B", "Suresh");
    fireEvent.click(screen.getByRole("button", { name: "Add rule" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A APART rule for g001 and g004 already exists");
    expect(api.addConstraint).toHaveBeenCalledWith("ev1", { kind: "APART", guestIds: ["g001", "g004"] });
    expect(onChanged).not.toHaveBeenCalled();
  });

  const twoRules: EventView = {
    ...withGuests,
    constraints: [
      { id: "c_1", kind: "APART", guestIds: ["g001", "g004"], createdAt: "2026-12-19T00:01:00Z" },
      { id: "c_2", kind: "TOGETHER", guestIds: ["g001", "g010"], createdAt: "2026-12-19T00:02:00Z" },
    ],
  };

  it("Remove calls delete and removes the row", async () => {
    deleteConstraint.mockResolvedValue({ deleted: "c_1" });
    const onChanged = vi.fn();
    render(<ConstraintsPanel event={twoRules} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove rule APART Ramesh Mama and Suresh Mama" }));
    await waitFor(() => expect(screen.queryByText(/Keep apart: Ramesh Mama ↔ Suresh Mama/)).toBeNull());
    expect(deleteConstraint).toHaveBeenCalledWith("ev1", "c_1");
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Keep together: Ramesh Mama ↔ Pinky Sharma/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove rule TOGETHER Ramesh Mama and Pinky Sharma" })).toBeEnabled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows Rule already removed on 404 and refreshes", async () => {
    deleteConstraint.mockRejectedValue(new ApiError("NOT_FOUND", "Constraint not found", 404));
    const onChanged = vi.fn();
    render(<ConstraintsPanel event={twoRules} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove rule TOGETHER Ramesh Mama and Pinky Sharma" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Rule already removed");
    expect(deleteConstraint).toHaveBeenCalledWith("ev1", "c_2");
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("keeps the row and shows the message on other errors", async () => {
    deleteConstraint.mockRejectedValue(new ApiError("UNAUTHORIZED", "Missing or wrong edit token", 401));
    const onChanged = vi.fn();
    render(<ConstraintsPanel event={twoRules} onChanged={onChanged} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove rule APART Ramesh Mama and Suresh Mama" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Missing or wrong edit token");
    expect(screen.getByText(/Keep apart: Ramesh Mama ↔ Suresh Mama/)).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
  });
});
