import { useMemo, useState } from "react";
import type { GuestView } from "../api/types";

function filterGuests(guests: GuestView[], query: string): GuestView[] {
  const q = query.trim().toLowerCase();
  if (q === "") return guests;
  return guests.filter((g) =>
    [g.name, g.household, g.group].some((v) => v !== null && v.toLowerCase().includes(q)),
  );
}

export default function GuestSearch({ guests }: { guests: GuestView[] }) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => filterGuests(guests, query), [guests, query]);

  if (guests.length === 0) return null;

  return (
    <section className="card gi-list" data-testid="guest-search" aria-labelledby="guest-search-heading">
      <h2 id="guest-search-heading">Find a guest</h2>
      <div className="field-row">
        <label className="field field-wide">
          <span>Search by name, household or group</span>
          <input type="text" value={query} onChange={(e) => setQuery(e.currentTarget.value)} />
        </label>
        <button type="button" onClick={() => setQuery("")} disabled={query === ""}>
          Clear search
        </button>
      </div>
      <p className="muted" aria-live="polite" data-testid="guest-search-count">
        {`${shown.length} of ${guests.length} guests`}
      </p>
      <div className="gi-table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Household</th>
              <th>Group</th>
              <th>Tags</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((g) => (
              <tr key={g.id}>
                <td>{g.name}</td>
                <td>{g.household ?? ""}</td>
                <td>{g.group ?? ""}</td>
                <td>{g.tags.join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
