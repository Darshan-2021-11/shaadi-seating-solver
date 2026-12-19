import type { EventView, GuestView, SolveView, TableView } from "../api/types";

export type Row = { table: TableView; guests: GuestView[] };

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Tables that have guests, in natural label order, each with guests sorted by name. */
export function seatedRows(event: EventView, solve: SolveView | null): Row[] {
  if (solve?.status !== "DONE" || !solve.result) return [];
  const byId = new Map(event.guests.map((g) => [g.id, g]));
  const rows: Row[] = [];
  for (const table of event.tables) {
    const guests = (solve.result.assignment[table.id] ?? [])
      .map((id) => byId.get(id))
      .filter((g): g is GuestView => g !== undefined)
      .sort((a, b) => collator.compare(a.name, b.name));
    if (guests.length > 0) rows.push({ table, guests });
  }
  return rows.sort((a, b) => collator.compare(a.table.label, b.table.label));
}

function quote(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function buildCsv(event: EventView, solve: SolveView | null): string {
  const lines = ["Table,Guest,Household,Group,Elder,Wheelchair"];
  for (const { table, guests } of seatedRows(event, solve)) {
    for (const g of guests) {
      lines.push(
        [
          table.label,
          g.name,
          g.household ?? "",
          g.group ?? "",
          g.tags.includes("elder") ? "yes" : "no",
          g.tags.includes("wheelchair") ? "yes" : "no",
        ]
          .map(quote)
          .join(","),
      );
    }
  }
  return lines.join("\r\n") + "\r\n";
}

export function csvFilename(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "event"}-seating.csv`;
}
