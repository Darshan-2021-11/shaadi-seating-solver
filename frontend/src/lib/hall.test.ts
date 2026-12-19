import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildTables, DEMO_HALL, toggleNumber, validateHallForm } from "./hall";

const EXPECTED = [
  { label: "T1", capacity: 10, warmth: "warm", accessible: false },
  { label: "T2", capacity: 10, warmth: "warm", accessible: false },
  { label: "T3", capacity: 10, warmth: "warm", accessible: true },
  { label: "T4", capacity: 10, warmth: "neutral", accessible: true },
  { label: "T5", capacity: 10, warmth: "neutral", accessible: false },
  { label: "T6", capacity: 10, warmth: "neutral", accessible: false },
  { label: "T7", capacity: 10, warmth: "neutral", accessible: false },
  { label: "T8", capacity: 10, warmth: "neutral", accessible: false },
  { label: "T9", capacity: 10, warmth: "neutral", accessible: false },
  { label: "T10", capacity: 10, warmth: "neutral", accessible: false },
  { label: "T11", capacity: 10, warmth: "neutral", accessible: false },
  { label: "T12", capacity: 10, warmth: "draughty", accessible: false },
  { label: "T13", capacity: 10, warmth: "draughty", accessible: false },
  { label: "T14", capacity: 10, warmth: "draughty", accessible: false },
];

const fixturePath = resolve(dirname(fileURLToPath(import.meta.url)), "../../../demo/fixtures/hall-demo.json");

describe("buildTables", () => {
  it("builds the 14-table demo hall", () => {
    expect(buildTables(DEMO_HALL)).toEqual(EXPECTED);
  });

  it.skipIf(!existsSync(fixturePath))("matches demo/fixtures/hall-demo.json", () => {
    const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as { tables: unknown[] };
    expect(buildTables(DEMO_HALL)).toEqual(fixture.tables);
  });

  it("ignores table numbers above tableCount", () => {
    const tables = buildTables({ ...DEMO_HALL, tableCount: 2, warm: [1, 5], accessible: [9] });
    expect(tables).toHaveLength(2);
    expect(tables.map((t) => t.warmth)).toEqual(["warm", "neutral"]);
    expect(tables.some((t) => t.accessible)).toBe(false);
  });
});

describe("toggleNumber", () => {
  it("adds sorted and unique, and removes", () => {
    expect(toggleNumber([3, 1], 2)).toEqual([1, 2, 3]);
    expect(toggleNumber([1, 2, 3], 2)).toEqual([1, 3]);
    expect(toggleNumber([1, 1], 4)).toEqual([1, 4]);
  });
});

describe("validateHallForm", () => {
  it("accepts the demo hall", () => {
    expect(validateHallForm(DEMO_HALL)).toBeNull();
  });

  it("rejects 0 tables", () => {
    expect(validateHallForm({ ...DEMO_HALL, tableCount: 0 })).not.toBeNull();
  });

  it("rejects a table that is both warm and draughty", () => {
    expect(validateHallForm({ ...DEMO_HALL, warm: [1, 12], draughty: [12] })).not.toBeNull();
  });

  it("rejects bad names and seat counts", () => {
    expect(validateHallForm({ ...DEMO_HALL, name: "  " })).not.toBeNull();
    expect(validateHallForm({ ...DEMO_HALL, seatsPerTable: 1 })).not.toBeNull();
    expect(validateHallForm({ ...DEMO_HALL, tableCount: 61 })).not.toBeNull();
  });

  it("caps total seats at 400, not the table count", () => {
    expect(validateHallForm({ ...DEMO_HALL, tableCount: 40, seatsPerTable: 10, draughty: [] })).toBeNull();
    expect(validateHallForm({ ...DEMO_HALL, tableCount: 41, seatsPerTable: 10 })).toMatch(/at most 400/);
    expect(validateHallForm({ ...DEMO_HALL, tableCount: 200, seatsPerTable: 2 })).toBeNull();
    expect(validateHallForm({ ...DEMO_HALL, seatsPerTable: 21 })).not.toBeNull();
  });
});
