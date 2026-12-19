import { describe, expect, it } from "vitest";
import type { EventView, GuestView, SolveResult } from "../api/types";
import { sampleEvent, sampleSolve } from "../test/sampleSolve";
import { buildTableCards, constraintMarks, GROUP_COLORS, groupColorMap } from "./chart";

const result = sampleSolve.result as SolveResult;

function guest(id: string, group: string | null): GuestView {
  return { id, name: id, household: null, group, tags: [] };
}

describe("groupColorMap", () => {
  it("follows first-appearance order", () => {
    expect(groupColorMap(sampleEvent.guests)).toEqual({
      "Bride family": GROUP_COLORS[0],
      "Groom family": GROUP_COLORS[1],
      "College friends": GROUP_COLORS[2],
    });
  });

  it("is deterministic, skips null groups and cycles colours", () => {
    const guests = [guest("a", null), ...Array.from({ length: 9 }, (_, i) => guest(`g${i}`, `G${i}`))];
    const first = groupColorMap(guests);
    expect(groupColorMap(guests)).toEqual(first);
    expect(Object.keys(first)).toEqual(Array.from({ length: 9 }, (_, i) => `G${i}`));
    expect(first.G0).toBe(GROUP_COLORS[0]);
    expect(first.G8).toBe(GROUP_COLORS[0]);
  });
});

describe("constraintMarks", () => {
  it("maps guest ids to apart and together marks", () => {
    expect(constraintMarks(sampleEvent)).toEqual({
      g4: ["apart"],
      g8: ["apart"],
      g6: ["together"],
      g7: ["together"],
    });
  });

  it("collects both marks for one guest", () => {
    const event: EventView = {
      ...sampleEvent,
      constraints: [
        { id: "x", kind: "APART", guestIds: ["g1", "g4"], createdAt: "" },
        { id: "y", kind: "TOGETHER", guestIds: ["g1", "g2"], createdAt: "" },
      ],
    };
    expect(constraintMarks(event).g1).toEqual(["apart", "together"]);
  });
});

describe("buildTableCards", () => {
  it("returns one card per table in table order with guests sorted by name", () => {
    const cards = buildTableCards(sampleEvent, result);
    expect(cards.map((c) => c.table.id)).toEqual(["t1", "t2", "t3", "t4"]);
    expect(cards.map((c) => c.seated)).toEqual([3, 2, 2, 1]);
    expect(cards[0].guests.map((g) => g.name)).toEqual(["Asha Rao", "Bina Rao", "Chetan Rao"]);
  });

  it("sorts unsorted input, skips unknown ids and gives empty tables zero guests", () => {
    const r: SolveResult = { ...result, assignment: { t1: ["g3", "nope", "g1"], t2: [] } };
    const cards = buildTableCards(sampleEvent, r);
    expect(cards).toHaveLength(4);
    expect(cards[0].guests.map((g) => g.id)).toEqual(["g1", "g3"]);
    expect(cards[0].seated).toBe(2);
    expect(cards[1].guests).toEqual([]);
    expect(cards[3].seated).toBe(0);
  });

  it("attaches violation messages by table id", () => {
    const r: SolveResult = {
      ...result,
      violations: [
        { code: "OVER_CAPACITY", tableId: "t2", guestIds: [], message: "T2 has 5 guests for 4 seats" },
        { code: "TOGETHER_SPLIT", tableId: null, guestIds: ["g1"], message: "split" },
      ],
    };
    const cards = buildTableCards(sampleEvent, r);
    expect(cards[1].violationMessages).toEqual(["T2 has 5 guests for 4 seats"]);
    expect(cards[0].violationMessages).toEqual([]);
  });
});
