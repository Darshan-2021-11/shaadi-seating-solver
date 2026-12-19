import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TableView } from "../api/types";
import HallPreview from "./HallPreview";

const tables: TableView[] = [
  { id: "t_1", label: "T1", capacity: 10, warmth: "warm", accessible: false },
  { id: "t_2", label: "T2", capacity: 10, warmth: "neutral", accessible: false },
  { id: "t_3", label: "T3", capacity: 10, warmth: "draughty", accessible: false },
];

describe("HallPreview heater toggle", () => {
  afterEach(() => cleanup());

  it("renders a Turn heater off button on a warm tile and reports the table id", () => {
    const onToggle = vi.fn();
    render(<HallPreview tables={tables} onToggleWarmth={onToggle} />);
    fireEvent.click(screen.getByRole("button", { name: "Turn heater off at T1" }));
    expect(onToggle).toHaveBeenCalledWith("t_1");
    expect(screen.getByRole("button", { name: "Turn heater on at T2" })).toBeInTheDocument();
    // F8: set-warmth accepts draughty, so a draughty tile can be set back to normal too.
    fireEvent.click(screen.getByRole("button", { name: "Set T3 to normal" }));
    expect(onToggle).toHaveBeenCalledWith("t_3");
    expect(screen.getAllByRole("button")).toHaveLength(3);
  });

  it("renders no buttons without onToggleWarmth", () => {
    render(<HallPreview tables={tables} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});
