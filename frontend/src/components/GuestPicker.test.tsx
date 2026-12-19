import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GuestView } from "../api/types";
import GuestPicker from "./GuestPicker";

const guests: GuestView[] = [
  { id: "g1", name: "Ramesh Mama", household: "Ramesh Sharma family", group: "Bride family", tags: [] },
  { id: "g2", name: "Pinky Sharma", household: null, group: "College friends", tags: [] },
  { id: "g3", name: "Riya Verma", household: "Verma - Riya", group: "Groom family", tags: [] },
];

function setup(list = guests) {
  const onChange = vi.fn();
  render(<GuestPicker label="Guest A" guests={list} value="" onChange={onChange} />);
  return { onChange, input: screen.getByRole("combobox", { name: "Guest A" }) };
}

describe("GuestPicker", () => {
  afterEach(() => cleanup());

  it("filters by name, household or group, case-insensitively", () => {
    const { input } = setup();
    fireEvent.focus(input);
    expect(screen.getAllByRole("option")).toHaveLength(3);
    fireEvent.change(input, { target: { value: "VERMA" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Riya VermaVerma - Riya"]);
    fireEvent.change(input, { target: { value: "college" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Pinky Sharma"]);
  });

  it("shows an empty message", () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: "zzz" } });
    expect(screen.queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByText("No guest matches")).toBeInTheDocument();
  });

  it("supports keyboard: arrows, Enter, Escape", () => {
    const { input, onChange } = setup();
    fireEvent.focus(input);
    const opts = screen.getAllByRole("option");
    expect(input).toHaveAttribute("aria-activedescendant", opts[0].id);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input).toHaveAttribute("aria-activedescendant", opts[1].id);
    fireEvent.keyDown(input, { key: "ArrowUp" });
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input).toHaveAttribute("aria-activedescendant", opts[0].id);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("g2");
    expect(input).toHaveAttribute("aria-expanded", "false");
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(input).toHaveAttribute("aria-expanded", "false");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("selects on click", () => {
    const { input, onChange } = setup();
    fireEvent.focus(input);
    fireEvent.click(screen.getByRole("option", { name: /Riya Verma/ }));
    expect(onChange).toHaveBeenCalledWith("g3");
  });

  it("caps at 50 and says how many more", () => {
    const many: GuestView[] = Array.from({ length: 120 }, (_, i) => ({
      id: `g${i}`,
      name: `Guest ${i}`,
      household: null,
      group: null,
      tags: [],
    }));
    const { input } = setup(many);
    fireEvent.focus(input);
    expect(screen.getAllByRole("option")).toHaveLength(50);
    expect(screen.getByText("70 more — keep typing")).toBeInTheDocument();
  });
});
