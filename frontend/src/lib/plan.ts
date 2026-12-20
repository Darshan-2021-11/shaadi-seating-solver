import type { EventView, SolveView } from "../api/types";

/** Table id -> guest ids (the SolveResult shape). */
export type TableAssignment = Record<string, string[]>;
/** Guest id -> table id (the evaluate / manual-save shape). */
export type GuestAssignment = Record<string, string>;

export function toGuestMap(a: TableAssignment): GuestAssignment {
  const out: GuestAssignment = {};
  for (const [tid, ids] of Object.entries(a)) for (const id of ids) out[id] = tid;
  return out;
}

export function toTableMap(event: EventView, g: GuestAssignment): TableAssignment {
  const out: TableAssignment = {};
  for (const t of event.tables) out[t.id] = [];
  for (const [gid, tid] of Object.entries(g)) (out[tid] ??= []).push(gid);
  return out;
}

/** Household key: trimmed, lower-case; null when the guest has none. */
function houseKey(h: string | null): string | null {
  const k = h?.trim().toLowerCase();
  return k ? k : null;
}

/** Guest ids that must sit together with `guestId` (always includes the guest). */
export function householdOf(event: EventView, guestId: string): string[] {
  const me = event.guests.find((g) => g.id === guestId);
  const key = me ? houseKey(me.household) : null;
  if (!me || key === null) return [guestId];
  return event.guests.filter((g) => houseKey(g.household) === key).map((g) => g.id);
}

/** Moves the whole household of `guestId` to `tableId`. Returns the same object when nothing changes. */
export function moveHousehold(event: EventView, a: GuestAssignment, guestId: string, tableId: string): GuestAssignment {
  const unit = householdOf(event, guestId);
  if (unit.every((id) => a[id] === tableId)) return a;
  const next = { ...a };
  for (const id of unit) next[id] = tableId;
  return next;
}

/** Guest ids that cannot be moved: pinned guests and everyone in a pinned guest's household. */
export function lockedGuestIds(event: EventView, pinned: ReadonlySet<string>): Set<string> {
  const locked = new Set<string>();
  for (const id of pinned) for (const m of householdOf(event, id)) locked.add(m);
  return locked;
}

export function sameAssignment(a: GuestAssignment, b: GuestAssignment): boolean {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}

/** The backend may return a manual plan's assignment as guest -> table; the UI always uses table -> guests. */
export function normalizeSolve<T extends SolveView | null>(s: T): T {
  if (!s || !s.result) return s;
  const raw = s.result.assignment as unknown as Record<string, unknown>;
  if (!Object.values(raw).some((v) => typeof v === "string")) return s;
  const flipped: TableAssignment = {};
  for (const [gid, tid] of Object.entries(raw as GuestAssignment)) (flipped[tid] ??= []).push(gid);
  return { ...s, result: { ...s.result, assignment: flipped } };
}

export function isManual(solve: SolveView | null): boolean {
  const r = solve?.result;
  if (!r) return false;
  if (r.source === "reseat" || r.solver === "cpsat" || r.solver === "cpsat-fallback") return false;
  return r.source === "manual" || r.bestSeed === null;
}
