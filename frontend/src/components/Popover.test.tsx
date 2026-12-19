import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GuestView } from "../api/types";
import GuestPicker from "./GuestPicker";
import Select from "./Select";

const guests: GuestView[] = [
  { id: "g1", name: "Ramesh Mama", household: null, group: null, tags: [] },
  { id: "g2", name: "Pinky Sharma", household: null, group: null, tags: [] },
];

function rect(top: number, height = 44): DOMRect {
  return { top, bottom: top + height, left: 20, right: 320, width: 300, height, x: 20, y: top, toJSON: () => ({}) };
}

afterEach(() => cleanup());

describe("popovers render in a portal above their step card", () => {
  it("renders the GuestPicker listbox as a child of document.body, outside a clipping card", () => {
    const { container } = render(
      <section className="card" style={{ overflow: "hidden" }}>
        <GuestPicker label="Guest A" guests={guests} value="" onChange={() => {}} />
      </section>,
    );
    fireEvent.focus(screen.getByRole("combobox", { name: "Guest A" }));
    const list = screen.getByRole("listbox");
    expect(list.parentElement).toBe(document.body);
    expect(container.contains(list)).toBe(false);
    expect(list).toBeVisible();
    expect(list).toHaveClass("pop");
    expect(screen.getAllByRole("option")).toHaveLength(2);
  });

  it("flips above the input when there is no room below", () => {
    render(<Select label="Table" value="" options={[{ value: "a", label: "T1" }]} onChange={() => {}} />);
    const trigger = screen.getByRole("combobox", { name: "Table" });
    Object.defineProperty(window, "innerHeight", { value: 600, configurable: true });
    (trigger.parentElement as HTMLElement).getBoundingClientRect = () => rect(540);
    fireEvent.click(trigger);
    const pop = screen.getByRole("listbox");
    expect(pop.dataset.placement).toBe("top");
    expect(pop.style.bottom).toBe("64px");
    expect(pop.style.top).toBe("auto");
  });

  it("opens below when there is room", () => {
    render(<Select label="Table" value="" options={[{ value: "a", label: "T1" }]} onChange={() => {}} />);
    const trigger = screen.getByRole("combobox", { name: "Table" });
    (trigger.parentElement as HTMLElement).getBoundingClientRect = () => rect(100);
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    fireEvent.click(trigger);
    const pop = screen.getByRole("listbox");
    expect(pop.dataset.placement).toBe("bottom");
    expect(pop.style.top).toBe("148px");
  });

  it("closes on an outside click and when the anchor scrolls out of view", () => {
    render(
      <>
        <button type="button">elsewhere</button>
        <Select label="Table" value="" options={[{ value: "a", label: "T1" }]} onChange={() => {}} />
      </>,
    );
    const trigger = screen.getByRole("combobox", { name: "Table" });
    (trigger.parentElement as HTMLElement).getBoundingClientRect = () => rect(100);
    fireEvent.click(trigger);
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("button", { name: "elsewhere" }));
    expect(screen.queryByRole("listbox")).toBeNull();

    fireEvent.click(trigger);
    expect(screen.getByRole("listbox")).toBeInTheDocument();
    (trigger.parentElement as HTMLElement).getBoundingClientRect = () => rect(-200);
    fireEvent.scroll(window);
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});

describe("Select", () => {
  it("is keyboard accessible and reports the chosen value", () => {
    const onChange = vi.fn();
    render(
      <Select
        label="Table"
        value=""
        onChange={onChange}
        placeholder="Choose a table"
        options={[
          { value: "t1", label: "T1" },
          { value: "t2", label: "T2" },
        ]}
      />,
    );
    const trigger = screen.getByRole("combobox", { name: "Table" });
    expect(trigger).toHaveTextContent("Choose a table");
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("t2");
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.keyDown(trigger, { key: "Enter" });
    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
