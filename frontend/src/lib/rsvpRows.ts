import type { GuestRow, Tag } from "../api/types";

const YES = new Set(["1", "yes", "y", "true", "x"]);

/** Parse pasted CSV rows (columns as the import CSV: name, household, group, tags). A header line is optional.
 * Throws an Error with a plain-English message on a bad row. Quoted fields are not supported. */
export function parseRsvpCsv(text: string): GuestRow[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim() !== "");
  if (lines.length === 0) return [];
  let header = ["name", "household", "group", "tags"];
  let start = 0;
  const first = lines[0].split(",").map((h) => h.trim().toLowerCase());
  if (first.includes("name")) {
    header = first;
    start = 1;
  }
  const col = (n: string) => header.indexOf(n);
  const rows: GuestRow[] = [];
  for (let i = start; i < lines.length; i++) {
    const f = lines[i].split(",").map((x) => x.trim());
    const get = (n: string) => (col(n) >= 0 ? (f[col(n)] ?? "") : "");
    const name = get("name");
    if (name === "" || name.length > 60) throw new Error(`Row ${i + 1}: the name must be 1 to 60 characters`);
    const tags = new Set<Tag>();
    for (const t of get("tags").split(";").map((x) => x.trim().toLowerCase()).filter(Boolean)) {
      if (t !== "elder" && t !== "wheelchair") throw new Error(`Row ${i + 1}: unknown tag "${t}" (use elder or wheelchair)`);
      tags.add(t);
    }
    if (YES.has(get("elder").toLowerCase())) tags.add("elder");
    if (YES.has(get("wheelchair").toLowerCase())) tags.add("wheelchair");
    rows.push(toRow(name, get("household"), get("group"), tags));
  }
  return rows;
}

/** One API row: `tags` is the CSV column; elder and wheelchair booleans are sent as well. */
export function toRow(name: string, household: string, group: string, tags: Set<Tag>): GuestRow {
  const row: GuestRow = { name: name.trim(), tags: [...tags].sort(), elder: tags.has("elder"), wheelchair: tags.has("wheelchair") };
  if (household.trim()) row.household = household.trim();
  if (group.trim()) row.group = group.trim();
  return row;
}
