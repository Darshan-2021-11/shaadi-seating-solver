import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EventView, SolveView } from "../api/types";
import { sampleEvent, sampleSolve } from "../test/sampleSolve";
import { buildCsv, csvFilename } from "../lib/exportData";
import ExportBar from "./ExportBar";

afterEach(cleanup);

const tricky: EventView = {
  ...sampleEvent,
  name: "Sharma & Verma Wedding!",
  tables: [
    { id: "a", label: "T10", capacity: 4, warmth: "warm", accessible: false },
    { id: "b", label: "T2", capacity: 4, warmth: "draughty", accessible: true },
  ],
  guests: [
    { id: "1", name: 'Rao, "Bunty" Singh', household: "Rao", group: "Groom side", tags: ["elder"] },
    { id: "2", name: "Asha", household: null, group: null, tags: ["wheelchair"] },
    { id: "3", name: "Zoya", household: null, group: "Friends", tags: [] },
  ],
};
const solve: SolveView = {
  ...sampleSolve,
  result: { ...sampleSolve.result!, assignment: { a: ["1"], b: ["3", "2"] } },
};

describe("CSV", () => {
  it("has header, natural table order, name order, quoting", () => {
    const lines = buildCsv(tricky, solve).split("\r\n");
    expect(lines[0]).toBe("Table,Guest,Household,Group,Elder,Wheelchair");
    expect(lines[1]).toBe("T2,Asha,,,no,yes");
    expect(lines[2]).toBe("T2,Zoya,,Friends,no,no");
    expect(lines[3]).toBe('T10,"Rao, ""Bunty"" Singh",Rao,Groom side,yes,no');
  });

  it("slugs the filename", () => {
    expect(csvFilename("Sharma & Verma Wedding!")).toBe("sharma-verma-wedding-seating.csv");
  });

  it("downloads a BOM-prefixed blob and revokes the url", async () => {
    let blob: Blob | undefined;
    const create = vi.fn((b: Blob) => ((blob = b), "blob:x"));
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<ExportBar event={tricky} solve={solve} />);
    fireEvent.click(screen.getByRole("button", { name: /Download CSV/ }));
    expect(click).toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith("blob:x");
    const bytes = await new Promise<Uint8Array>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer));
      r.readAsArrayBuffer(blob!);
    });
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    click.mockRestore();
  });
});

describe("ExportBar", () => {
  it("is hidden without a plan", () => {
    render(<ExportBar event={tricky} solve={null} />);
    expect(screen.queryByTestId("export-bar")).toBeNull();
    expect(screen.queryByTestId("print-section")).toBeNull();
  });

  it("renders a card per table and a place card per guest, then prints", () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    render(<ExportBar event={tricky} solve={solve} />);
    expect(screen.getAllByTestId("table-card")).toHaveLength(2);
    expect(screen.getAllByTestId("place-card")).toHaveLength(3);
    expect(screen.getByText("Draughty / Accessible")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Print table cards/ }));
    expect(print).toHaveBeenCalled();
  });

  it("paginates place cards at 24 per page", () => {
    const guests = Array.from({ length: 30 }, (_, i) => ({
      id: `g${i}`,
      name: `Guest ${i}`,
      household: null,
      group: null,
      tags: [] as [],
    }));
    const ev = { ...tricky, guests };
    const s: SolveView = { ...solve, result: { ...solve.result!, assignment: { a: guests.map((g) => g.id) } } };
    render(<ExportBar event={ev} solve={s} />);
    expect(screen.getAllByTestId("place-card")).toHaveLength(30);
    expect(document.body.querySelectorAll(".print-place-page")).toHaveLength(2);
  });
});
