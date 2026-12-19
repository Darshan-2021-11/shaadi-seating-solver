import type { EventView, GuestView, SolveResult, TableView } from "../api/types";

/** Group dot colours: CSS variables from styles.css (palette.md); chips are dark with a coloured dot. */
export const GROUP_COLORS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `var(--group-${n})`);
export const NO_GROUP_COLOR = "var(--group-none)";

/** Groups ordered by first appearance in `guests`; colours cycle through GROUP_COLORS. */
export function groupColorMap(guests: GuestView[]): Record<string, string> {
  const map: Record<string, string> = {};
  let next = 0;
  for (const g of guests) {
    if (g.group === null || Object.prototype.hasOwnProperty.call(map, g.group)) continue;
    map[g.group] = GROUP_COLORS[next % GROUP_COLORS.length];
    next += 1;
  }
  return map;
}

export type Mark = "apart" | "together";

/** Guest id → marks from event.constraints. */
export function constraintMarks(event: EventView): Record<string, Mark[]> {
  const marks: Record<string, Mark[]> = {};
  for (const c of event.constraints) {
    if (c.kind === "PIN") continue;
    const mark: Mark = c.kind === "APART" ? "apart" : "together";
    for (const id of c.guestIds) {
      const list = (marks[id] ??= []);
      if (!list.includes(mark)) list.push(mark);
    }
  }
  return marks;
}

/** Guest ids that have a PIN rule. */
export function pinnedGuestIds(event: EventView): Set<string> {
  return new Set(event.constraints.filter((c) => c.kind === "PIN").map((c) => c.guestIds[0]));
}

export interface TableCard { table: TableView; guests: GuestView[]; seated: number; violationMessages: string[] }

/** One card per event.tables entry, in table order; guests sorted by name; unknown ids skipped. */
export function buildTableCards(event: EventView, result: SolveResult): TableCard[] {
  const byId = new Map(event.guests.map((g) => [g.id, g]));
  return event.tables.map((table) => {
    const guests = (result.assignment[table.id] ?? [])
      .map((id) => byId.get(id))
      .filter((g): g is GuestView => g !== undefined)
      .sort((a, b) => a.name.localeCompare(b.name));
    const violationMessages = result.violations.filter((v) => v.tableId === table.id).map((v) => v.message);
    return { table, guests, seated: guests.length, violationMessages };
  });
}
