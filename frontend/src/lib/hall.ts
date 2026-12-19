import type { NewTable } from "../api/types";

export interface HallForm {
  name: string;
  tableCount: number;
  seatsPerTable: number;
  warm: number[]; // table numbers are 1-based
  draughty: number[];
  accessible: number[];
}

export const DEMO_HALL: HallForm = {
  name: "Sharma-Verma Wedding",
  tableCount: 14,
  seatsPerTable: 10,
  warm: [1, 2, 3],
  draughty: [12, 13, 14],
  accessible: [3, 4],
};

export const MAX_TOTAL_SEATS = 400;
export const MAX_GUESTS = 400;

export function buildTables(form: HallForm): NewTable[] {
  const count = Number.isInteger(form.tableCount) && form.tableCount > 0 ? form.tableCount : 0;
  const tables: NewTable[] = [];
  for (let n = 1; n <= count; n++) {
    tables.push({
      label: `T${n}`,
      capacity: form.seatsPerTable,
      warmth: form.warm.includes(n) ? "warm" : form.draughty.includes(n) ? "draughty" : "neutral",
      accessible: form.accessible.includes(n),
    });
  }
  return tables;
}

export function toggleNumber(list: number[], n: number): number[] {
  const set = new Set(list);
  if (set.has(n)) set.delete(n);
  else set.add(n);
  return [...set].sort((a, b) => a - b);
}

export function validateHallForm(form: HallForm): string | null {
  const name = form.name.trim();
  if (name.length < 1 || name.length > 80) return "Event name must be 1 to 80 characters.";
  if (!Number.isInteger(form.tableCount) || form.tableCount < 1) {
    return "Number of tables must be at least 1.";
  }
  if (!Number.isInteger(form.seatsPerTable) || form.seatsPerTable < 2 || form.seatsPerTable > 20) {
    return "Seats per table must be between 2 and 20.";
  }
  const totalSeats = form.tableCount * form.seatsPerTable;
  if (totalSeats > MAX_TOTAL_SEATS) {
    return `Total seats must be at most ${MAX_TOTAL_SEATS} (now ${totalSeats}).`;
  }
  const both = form.warm.find((n) => form.draughty.includes(n));
  if (both !== undefined) return `Table T${both} cannot be both warm and draughty.`;
  return null;
}
