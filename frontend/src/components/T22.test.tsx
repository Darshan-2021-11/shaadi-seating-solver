import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { t22Event } from "../test/t22Fixtures";
import AddGuestsPanel from "./AddGuestsPanel";
import type { GuestRow } from "../api/types";

vi.mock("../api", () => ({
  api: { rsvp: vi.fn(), startSolve: vi.fn(), getSolve: vi.fn() },
  ApiError: class extends Error {},
}));

const rsvp = api.rsvp as unknown as ReturnType<typeof vi.fn>;

function renderPanel() {
  // The panel hands rows to the Guests section; here the section is replaced by the rsvp mock.
  const apply = async (add: GuestRow[]) => {
    await (rsvp as unknown as (...a: unknown[]) => Promise<unknown>)("ev", "tok", { add, remove: [] });
  };
  const view = render(<AddGuestsPanel event={t22Event} apply={apply} />);
  fireEvent.click(screen.getByRole("button", { name: "Add guests" }));
  return view;
}

describe("add guests household and group comboboxes", () => {
  beforeEach(() => rsvp.mockReset());
  afterEach(() => cleanup());

  it("offers existing households from the guest list and pre-fills that household's group", async () => {
    rsvp.mockResolvedValue({ guestCount: 4, summary: t22Event.guestSummary, added: [], removed: [], removedConstraints: [] });
    renderPanel();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Meera Sharma" } });
    const household = screen.getByRole("combobox", { name: "Household (family)" });
    fireEvent.focus(household);
    const list = screen.getByRole("listbox");
    expect(list.parentElement).toBe(document.body);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Sharma - Dadi2 members · Bride family"]);
    fireEvent.click(screen.getByRole("option", { name: /Sharma - Dadi/ }));
    expect(household).toHaveValue("Sharma - Dadi");
    expect(screen.getByRole("combobox", { name: "Group" })).toHaveValue("Bride family");
    fireEvent.click(screen.getByRole("button", { name: "Add to guest list" }));
    await waitFor(() => expect(rsvp).toHaveBeenCalled());
    expect(rsvp.mock.calls[0][2].add[0]).toMatchObject({ name: "Meera Sharma", household: "Sharma - Dadi", group: "Bride family" });
  });

  it("creates a new household and a new group when nothing matches exactly", async () => {
    rsvp.mockResolvedValue({ guestCount: 4, summary: t22Event.guestSummary, added: [], removed: [], removedConstraints: [] });
    renderPanel();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Arun Joshi" } });
    const household = screen.getByRole("combobox", { name: "Household (family)" });
    fireEvent.focus(household);
    fireEvent.change(household, { target: { value: "Joshi" } });
    expect(screen.queryByRole("option", { name: /Sharma/ })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: 'Add new household "Joshi"' }));
    expect(household).toHaveValue("Joshi");
    const group = screen.getByRole("combobox", { name: "Group" });
    fireEvent.focus(group);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Bride family2 guests", "Groom family1 guest"]);
    fireEvent.change(group, { target: { value: "College friends" } });
    fireEvent.click(screen.getByRole("option", { name: 'Add new group "College friends"' }));
    fireEvent.click(screen.getByRole("button", { name: "Add to guest list" }));
    await waitFor(() => expect(rsvp).toHaveBeenCalled());
    expect(rsvp.mock.calls[0][2].add[0]).toMatchObject({ name: "Arun Joshi", household: "Joshi", group: "College friends" });
  });

  it("styles elder and wheelchair as toggles that still behave as checkboxes", async () => {
    rsvp.mockResolvedValue({ guestCount: 4, summary: t22Event.guestSummary, added: [], removed: [], removedConstraints: [] });
    renderPanel();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Arun Joshi" } });
    const elder = screen.getByRole("checkbox", { name: "Elder" });
    fireEvent.click(elder);
    expect(elder).toBeChecked();
    expect(elder.closest("label")).toHaveClass("lr-toggle", "is-on");
    fireEvent.click(screen.getByRole("button", { name: "Add to guest list" }));
    await waitFor(() => expect(rsvp).toHaveBeenCalled());
    expect(rsvp.mock.calls[0][2].add[0]).toMatchObject({ tags: ["elder"], elder: true, wheelchair: false });
  });
});
