import type { CSSProperties } from "react";
import type { EventView, GuestView, SolveView, TableView } from "../api/types";
import { buildTableCards, constraintMarks, groupColorMap, NO_GROUP_COLOR, type Mark } from "../lib/chart";
import "./SeatingChart.css";

const MARK_STYLE: Record<Mark, { border: string; title: string }> = {
  apart: { border: "2px solid #C0392B", title: "Kept apart" },
  together: { border: "2px solid #2E8B57", title: "Kept together" },
};

function TableIcons({ table }: { table: TableView }) {
  return (
    <span className="sc-table-icons">
      {table.warmth === "warm" && <span role="img" aria-label="warm" title="Warm">🔥</span>}
      {table.warmth === "draughty" && <span role="img" aria-label="draughty" title="Draughty">🌬️</span>}
      {table.accessible && <span role="img" aria-label="wheelchair space" title="Wheelchair space">♿</span>}
    </span>
  );
}

function GuestChip({ guest, color, marks }: { guest: GuestView; color: string; marks: Mark[] }) {
  const first = marks[0];
  const style: CSSProperties = { background: color };
  if (first) style.border = MARK_STYLE[first].border;
  const title = marks.length > 0 ? marks.map((m) => MARK_STYLE[m].title).join(" · ") : undefined;
  return (
    <li className="sc-chip" style={style} title={title}>
      <span>{guest.name}</span>
      {guest.tags.includes("elder") && <span role="img" aria-label="elder">👵</span>}
      {guest.tags.includes("wheelchair") && <span role="img" aria-label="wheelchair user">♿</span>}
    </li>
  );
}

export default function SeatingChart({ event, solve }: { event: EventView; solve: SolveView | null }) {
  if (solve?.status !== "DONE" || !solve.result) return null;
  const colors = groupColorMap(event.guests);
  const marks = constraintMarks(event);
  const cards = buildTableCards(event, solve.result);

  return (
    <section className="card seating-chart" data-testid="seating-chart" aria-labelledby="seating-heading">
      <h2 id="seating-heading">Seating plan</h2>
      <ul className="sc-legend" aria-label="Legend">
        {Object.entries(colors).map(([group, color]) => (
          <li key={group}>
            <span className="sc-swatch" style={{ background: color }} aria-hidden="true" />
            {group}
          </li>
        ))}
        <li><span aria-hidden="true">🔥</span> warm</li>
        <li><span aria-hidden="true">🌬️</span> draughty</li>
        <li><span aria-hidden="true">♿</span> wheelchair space</li>
        <li><span aria-hidden="true">👵</span> elder</li>
      </ul>
      <div className="sc-grid">
        {cards.map(({ table, guests, seated, violationMessages }) => (
          <article
            key={table.id}
            className={violationMessages.length > 0 ? "sc-table sc-table-violation" : "sc-table"}
            aria-label={`Table ${table.label}`}
          >
            <header className="sc-table-header">
              <span className="sc-table-label">{table.label}</span>
              <TableIcons table={table} />
              <span className="sc-table-count">
                {seated}/{table.capacity}
              </span>
            </header>
            {guests.length === 0 ? (
              <p className="sc-empty">Empty</p>
            ) : (
              <ul className="sc-chips">
                {guests.map((g) => (
                  <GuestChip
                    key={g.id}
                    guest={g}
                    color={g.group !== null ? (colors[g.group] ?? NO_GROUP_COLOR) : NO_GROUP_COLOR}
                    marks={marks[g.id] ?? []}
                  />
                ))}
              </ul>
            )}
            {violationMessages.length > 0 && (
              <ul className="sc-violations">
                {violationMessages.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
