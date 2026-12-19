import type { EventView, GuestView, SolveResult, TableView } from "../api/types";

/** Chip backgrounds; chip text is #1F1A17. */
export const GROUP_COLORS = ["#F4C7A1", "#B8D8BA", "#C9C3E6", "#F7E3A3", "#A9D6E5", "#F2B5C4", "#D9D9D9", "#CFE3B3"];
export const NO_GROUP_COLOR = "#EEEEEE";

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
    const mark: Mark = c.kind === "APART" ? "apart" : "together";
    for (const id of c.guestIds) {
      const list = (marks[id] ??= []);
      if (!list.includes(mark)) list.push(mark);
    }
  }
  return marks;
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
