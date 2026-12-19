import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { GuestView } from "../api/types";
import GuestSearch from "./GuestSearch";

const guests: GuestView[] = [
  { id: "g001", name: "Ramesh Mama", household: "Ramesh Sharma family", group: "Bride family", tags: [] },
  { id: "g002", name: "Pinky Sharma", household: null, group: "College friends", tags: [] },
  { id: "g003", name: "Riya Verma", household: "Verma - Riya", group: "Groom family", tags: [] },
  { id: "g004", name: "Kamla Devi (Dadi)", household: "Sharma - Dadi", group: null, tags: ["elder"] },
];

function rowNames(): string[] {
  const body = screen.getAllByRole("rowgroup")[1];
  return within(body)
    .queryAllByRole("row")
    .map((r) => within(r).getAllByRole("cell")[0].textContent ?? "");
}

function search(value: string) {
  fireEvent.change(screen.getByLabelText("Search by name, household or group"), { target: { value } });
}

describe("GuestSearch", () => {
  afterEach(() => cleanup());

  it("renders nothing before guests are imported", () => {
    const { container } = render(<GuestSearch guests={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows all guests and the N of M count", () => {
    render(<GuestSearch guests={guests} />);
    expect(screen.getByTestId("guest-search-count")).toHaveTextContent("4 of 4 guests");
    expect(rowNames()).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Clear search" })).toBeDisabled();
  });

  it("filters by name", () => {
    render(<GuestSearch guests={guests} />);
    search("pinky");
    expect(rowNames()).toEqual(["Pinky Sharma"]);
    expect(screen.getByTestId("guest-search-count")).toHaveTextContent("1 of 4 guests");
  });

  it("filters by household", () => {
    render(<GuestSearch guests={guests} />);
    search("DADI");
    expect(rowNames()).toEqual(["Kamla Devi (Dadi)"]);
    search("verma - ");
    expect(rowNames()).toEqual(["Riya Verma"]);
  });

  it("trims the query and treats blank as no filter", () => {
    render(<GuestSearch guests={guests} />);
    search("  RIYA  ");
    expect(rowNames()).toEqual(["Riya Verma"]);
    search("   ");
    expect(screen.getByTestId("guest-search-count")).toHaveTextContent("4 of 4 guests");
  });

  it("filters by group and clears", () => {
    render(<GuestSearch guests={guests} />);
    search("family");
    expect(rowNames()).toEqual(["Ramesh Mama", "Riya Verma"]);
    expect(screen.getByTestId("guest-search-count")).toHaveTextContent("2 of 4 guests");
    search("nobody");
    expect(screen.getByTestId("guest-search-count")).toHaveTextContent("0 of 4 guests");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByTestId("guest-search-count")).toHaveTextContent("4 of 4 guests");
    expect((screen.getByLabelText("Search by name, household or group") as HTMLInputElement).value).toBe("");
  });
});
