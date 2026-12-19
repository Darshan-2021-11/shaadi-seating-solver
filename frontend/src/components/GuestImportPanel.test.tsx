import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { EventView } from "../api/types";
import GuestImportPanel from "./GuestImportPanel";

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
  return { api: { importGuests: vi.fn() }, ApiError };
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

describe("GuestImportPanel", () => {
  it("shows the summary tabs when guests are imported", () => {
    const event: EventView = {
      ...baseEvent,
      guests: [{ id: "g001", name: "Kamla Devi (Dadi)", household: "Sharma - Dadi", group: "Bride family", tags: ["elder", "wheelchair"] }],
      guestSummary: { guests: 120, households: 40, groups: 6, elders: 14, wheelchair: 2 },
    };
    render(<GuestImportPanel event={event} onChanged={() => {}} />);
    expect(screen.getByRole("tab", { name: "All guests" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "40 households" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "2 wheelchair users" })).toBeInTheDocument();
    expect(screen.getByText("Kamla Devi (Dadi)")).toBeInTheDocument();
    expect(screen.queryByLabelText("Upload guest CSV")).toBeNull();
  });

  it("shows the upload control when there are no guests", () => {
    render(<GuestImportPanel event={baseEvent} onChanged={() => {}} />);
    expect(screen.getByLabelText("Upload guest CSV")).toBeInTheDocument();
    expect(screen.getByText("Download sample CSV")).toHaveAttribute("href", "/sample-guests.csv");
  });

  it("serves a sample CSV identical to the fixture", () => {
    const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)));
    const sample = read("../../public/sample-guests.csv");
    const fixture = read("../../../demo/fixtures/sharma-verma-wedding.csv");
    expect(sample.equals(fixture)).toBe(true);
  });
});
