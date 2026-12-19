import type { HallTableInput, NewTable, TableView, Warmth } from "../api/types";
import { MAX_TOTAL_SEATS } from "./hall";

/** One tile in the hall editor. `key` is a stable React key; `id` is set for tables that already exist (F8). */
export interface EditTable {
  key: string;
  id?: string;
  label: string;
  capacity: number;
  warmth: Warmth;
  accessible: boolean;
}

export const MIN_CAPACITY = 2;
export const MAX_CAPACITY = 20;
export const DEFAULT_CAPACITY = 10;

let keySeq = 0;
export function newKey(): string {
  keySeq += 1;
  return `k${keySeq}`;
}

export function fromTables(tables: (TableView | NewTable)[]): EditTable[] {
  return tables.map((t) => ({
    key: newKey(),
    ...("id" in t ? { id: t.id } : {}),
    label: t.label,
    capacity: t.capacity,
    warmth: t.warmth,
    accessible: t.accessible,
  }));
}

export function toInputs(tables: EditTable[]): HallTableInput[] {
  return tables.map((t) => ({
    ...(t.id !== undefined ? { id: t.id } : {}),
    label: t.label.trim(),
    capacity: t.capacity,
    warmth: t.warmth,
    accessible: t.accessible,
  }));
}

export function toNewTables(tables: EditTable[]): NewTable[] {
  return tables.map((t) => ({ label: t.label.trim(), capacity: t.capacity, warmth: t.warmth, accessible: t.accessible }));
}

export function totalSeats(tables: EditTable[]): number {
  return tables.reduce((n, t) => n + t.capacity, 0);
}

export function accessibleSeats(tables: EditTable[]): number {
  return tables.filter((t) => t.accessible).reduce((n, t) => n + t.capacity, 0);
}

/** The next unused label of the form T<n>. */
export function nextLabel(tables: EditTable[]): string {
  const used = new Set(tables.map((t) => t.label.trim().toLowerCase()));
  let n = tables.length + 1;
  while (used.has(`t${n}`)) n += 1;
  return `T${n}`;
}

export function sameHall(a: EditTable[], b: EditTable[]): boolean {
  return (
    a.length === b.length &&
    a.every((t, i) => {
      const u = b[i];
      return t.id === u.id && t.label === u.label && t.capacity === u.capacity && t.warmth === u.warmth && t.accessible === u.accessible;
    })
  );
}

/** Errors that block Save (the server checks the same rules). */
export function hallErrors(tables: EditTable[]): string[] {
  const errors: string[] = [];
  if (tables.length < 1) errors.push("A hall needs at least 1 table.");
  const seen = new Set<string>();
  for (const t of tables) {
    const label = t.label.trim();
    if (label === "") errors.push("Every table needs a label.");
    else if (seen.has(label.toLowerCase())) errors.push(`The label "${label}" is used twice. Labels must be unique.`);
    seen.add(label.toLowerCase());
  }
  const seats = totalSeats(tables);
  if (seats > MAX_TOTAL_SEATS) errors.push(`Total seats must be at most ${MAX_TOTAL_SEATS} (now ${seats}).`);
  return [...new Set(errors)];
}

/** Warnings that the server would reject once guests exist. Shown before saving. */
export function hallWarnings(tables: EditTable[], guestCount: number, wheelchairCount: number): string[] {
  const warnings: string[] = [];
  const seats = totalSeats(tables);
  if (seats < guestCount) warnings.push(`${seats} seats for ${guestCount} guests. Add seats before saving.`);
  const access = accessibleSeats(tables);
  if (access < wheelchairCount) {
    warnings.push(`${access} accessible seats for ${wheelchairCount} wheelchair users. Mark another table accessible.`);
  }
  return warnings;
}
