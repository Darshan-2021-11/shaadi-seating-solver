import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Combobox from "./Combobox";
import type { SelectOption } from "./Select";

const options: SelectOption[] = [
  { value: "Sharma family", label: "Sharma family", hint: "3 members" },
  { value: "Verma - Riya", label: "Verma - Riya", hint: "1 member" },
];

function Harness({ onPick }: { onPick: (o: SelectOption | null) => void }) {
  const [v, setV] = useState("");
  return (
    <Combobox
      label="Household"
      noun="household"
      value={v}
      options={options}
      onChange={(t, o) => {
        setV(t);
        onPick(o);
      }}
    />
  );
}

afterEach(() => cleanup());

describe("Combobox (creatable)", () => {
  it("offers existing entries, filters by typing, and picks one", () => {
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    const input = screen.getByRole("combobox", { name: "Household" });
    fireEvent.focus(input);
    expect(screen.getAllByRole("option")).toHaveLength(2);
    fireEvent.change(input, { target: { value: "verm" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Verma - Riya1 member", 'Add new household "verm"']);
    fireEvent.click(screen.getByRole("option", { name: /Verma - Riya/ }));
    expect(input).toHaveValue("Verma - Riya");
    expect(onPick).toHaveBeenLastCalledWith(options[1]);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("offers Add new when there is no exact match, and not when there is", () => {
    render(<Harness onPick={() => {}} />);
    const input = screen.getByRole("combobox", { name: "Household" });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Joshi family" } });
    fireEvent.click(screen.getByRole("option", { name: 'Add new household "Joshi family"' }));
    expect(input).toHaveValue("Joshi family");
    fireEvent.change(input, { target: { value: "sharma FAMILY" } });
    expect(screen.queryByRole("option", { name: /Add new/ })).toBeNull();
  });

  it("supports the keyboard", () => {
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    const input = screen.getByRole("combobox", { name: "Household" });
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input).toHaveValue("Verma - Riya");
    fireEvent.change(input, { target: { value: "Zed" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input).toHaveValue("Zed");
    expect(onPick).toHaveBeenLastCalledWith(null);
  });
});
