import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { GuestView } from "../api/types";
import GuestTabs from "./GuestTabs";

const guests: GuestView[] = [
  { id: "g001", name: "Ramesh Mama", household: "Ramesh Sharma family", group: "Bride family", tags: [] },
  { id: "g002", name: "Pinky Sharma", household: null, group: "College friends", tags: [] },
  { id: "g003", name: "Riya Verma", household: "Verma - Riya", group: "Groom family", tags: [] },
  { id: "g004", name: "Kamla Devi (Dadi)", household: "Sharma - Dadi", group: null, tags: ["elder", "wheelchair"] },
  { id: "g005", name: "Anil Sharma", household: "Ramesh Sharma family", group: "Bride family", tags: [] },
];

const SUMMARY = { guests: 4, households: 3, groups: 3, elders: 1, wheelchair: 1 };

function rowNames(): string[] {
  const body = screen.getAllByRole("rowgroup")[1];
  return within(body)
    .queryAllByRole("row")
    .map((r) => within(r).getAllByRole("cell")[0].textContent ?? "");
}

function search(value: string) {
  fireEvent.change(screen.getByLabelText("Search by name, household or group"), { target: { value } });
}

describe("GuestTabs search on the All tab", () => {
  afterEach(() => cleanup());

  it("renders nothing before guests are imported", () => {
    const { container } = render(<GuestTabs guests={[]} summary={SUMMARY} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows all guests and the N of M count", () => {
    render(<GuestTabs guests={guests} summary={SUMMARY} />);
    expect(screen.getByTestId("guest-search-count")).toHaveTextContent("5 of 5 guests");
    expect(rowNames()).toHaveLength(5);
    expect(screen.getByRole("button", { name: "Clear search" })).toBeDisabled();
  });

  it("filters by name", () => {
    render(<GuestTabs guests={guests} summary={SUMMARY} />);
    search("pinky");
    expect(rowNames()).toEqual(["Pinky Sharma"]);
    expect(screen.getByTestId("guest-search-count")).toHaveTextContent("1 of 5 guests");
  });

  it("filters by household", () => {
    render(<GuestTabs guests={guests} summary={SUMMARY} />);
    search("DADI");
    expect(rowNames()).toEqual(["Kamla Devi (Dadi)"]);
    search("verma - ");
    expect(rowNames()).toEqual(["Riya Verma"]);
  });

  it("trims the query and treats blank as no filter", () => {
    render(<GuestTabs guests={guests} summary={SUMMARY} />);
    search("  RIYA  ");
    expect(rowNames()).toEqual(["Riya Verma"]);
    search("   ");
    expect(screen.getByTestId("guest-search-count")).toHaveTextContent("5 of 5 guests");
  });

  it("filters by group and clears", () => {
    render(<GuestTabs guests={guests} summary={SUMMARY} />);
    search("family");
    expect(rowNames()).toEqual(["Ramesh Mama", "Riya Verma", "Anil Sharma"]);
    expect(screen.getByTestId("guest-search-count")).toHaveTextContent("3 of 5 guests");
    search("nobody");
    expect(screen.getByTestId("guest-search-count")).toHaveTextContent("0 of 5 guests");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.getByTestId("guest-search-count")).toHaveTextContent("5 of 5 guests");
    expect((screen.getByLabelText("Search by name, household or group") as HTMLInputElement).value).toBe("");
  });
});

describe("GuestTabs tabs", () => {
  afterEach(() => cleanup());

  it("renders the summary as an accessible tablist with the five tabs", () => {
    render(<GuestTabs guests={guests} summary={SUMMARY} />);
    const tabs = screen.getAllByRole("tab").map((t) => t.textContent);
    expect(tabs).toEqual(["All guests", "3 households", "3 groups", "1 elders", "1 wheelchair users"]);
    expect(screen.getByRole("tab", { name: "All guests" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toBeInTheDocument();
  });

  it("households tab lists households with member names and size", () => {
    render(<GuestTabs guests={guests} summary={SUMMARY} />);
    fireEvent.click(screen.getByRole("tab", { name: "3 households" }));
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByText("Ramesh Sharma family")).toBeInTheDocument();
    expect(within(panel).getByText("2 members")).toBeInTheDocument();
    expect(within(panel).getAllByText("1 member")).toHaveLength(2);
    expect(within(panel).getByText("Anil Sharma")).toBeInTheDocument();
    expect(screen.getByTestId("guest-search-count")).toHaveTextContent("3 of 3 households");
  });

  it("groups tab lists groups with member counts and members", () => {
    render(<GuestTabs guests={guests} summary={SUMMARY} />);
    fireEvent.click(screen.getByRole("tab", { name: "3 groups" }));
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByText("Bride family")).toBeInTheDocument();
    expect(within(panel).getByText("2 members")).toBeInTheDocument();
    expect(within(panel).getByText("Ramesh Mama")).toBeInTheDocument();
  });

  it("elders and wheelchair tabs show a filtered guest table", () => {
    render(<GuestTabs guests={guests} summary={SUMMARY} />);
    fireEvent.click(screen.getByRole("tab", { name: "1 elders" }));
    expect(rowNames()).toEqual(["Kamla Devi (Dadi)"]);
    fireEvent.click(screen.getByRole("tab", { name: "1 wheelchair users" }));
    expect(rowNames()).toEqual(["Kamla Devi (Dadi)"]);
    expect(screen.getByTestId("guest-search-count")).toHaveTextContent("1 of 1 guests");
  });

  it("keeps the search working within the current tab", () => {
    render(<GuestTabs guests={guests} summary={SUMMARY} />);
    fireEvent.click(screen.getByRole("tab", { name: "3 households" }));
    search("anil");
    const panel = screen.getByRole("tabpanel");
    expect(within(panel).getByText("Ramesh Sharma family")).toBeInTheDocument();
    expect(within(panel).queryByText("Verma - Riya")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "1 elders" }));
    expect(screen.getByTestId("guest-search-count")).toHaveTextContent("0 of 1 guests");
    search("");
    expect(rowNames()).toEqual(["Kamla Devi (Dadi)"]);
  });

  it("is keyboard accessible: arrows, Home and End move focus and selection", () => {
    render(<GuestTabs guests={guests} summary={SUMMARY} />);
    const all = screen.getByRole("tab", { name: "All guests" });
    all.focus();
    expect(all).toHaveAttribute("tabindex", "0");
    fireEvent.keyDown(all, { key: "ArrowRight" });
    const hh = screen.getByRole("tab", { name: "3 households" });
    expect(hh).toHaveAttribute("aria-selected", "true");
    expect(hh).toHaveFocus();
    expect(all).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(hh, { key: "End" });
    expect(screen.getByRole("tab", { name: "1 wheelchair users" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("tab", { name: "1 wheelchair users" }), { key: "ArrowRight" });
    expect(all).toHaveFocus();
    fireEvent.keyDown(all, { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: "1 wheelchair users" })).toHaveAttribute("aria-selected", "true");
  });
});
