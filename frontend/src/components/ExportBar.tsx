import { createPortal } from "react-dom";
import type { EventView, SolveView, TableView } from "../api/types";
import { buildCsv, csvFilename, seatedRows, type Row } from "../lib/exportData";
import Icon from "./icons";
import "./ExportBar.css";

function downloadCsv(event: EventView, solve: SolveView | null) {
  const blob = new Blob(["﻿", buildCsv(event, solve)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = csvFilename(event.name);
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function markers(t: TableView): string[] {
  const m: string[] = [];
  if (t.warmth === "warm") m.push("Warm");
  if (t.warmth === "draughty") m.push("Draughty");
  if (t.accessible) m.push("Accessible");
  return m;
}

const PLACE_CARDS_PER_PAGE = 24;

function PrintSection({ event, rows }: { event: EventView; rows: Row[] }) {
  const cards = rows.flatMap((r) => r.guests.map((g) => ({ guest: g, table: r.table })));
  const pages: (typeof cards)[] = [];
  for (let i = 0; i < cards.length; i += PLACE_CARDS_PER_PAGE) pages.push(cards.slice(i, i + PLACE_CARDS_PER_PAGE));
  return (
    <div className="print-root" data-testid="print-section">
      {rows.map(({ table, guests }) => (
        <section className="print-table-card" key={table.id} data-testid="table-card">
          <p className="ptc-event">{event.name}</p>
          <h2 className="ptc-label">{table.label}</h2>
          <p className="ptc-markers">{markers(table).join(" / ") || "Standard table"}</p>
          <ul className="ptc-guests">
            {guests.map((g) => (
              <li key={g.id}>
                <span className="ptc-name">{g.name}</span>
                {g.group && <span className="ptc-group">{g.group}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {pages.map((page, i) => (
        <section className="print-place-page" key={i}>
          {page.map(({ guest, table }) => (
            <div className="print-place-card" key={guest.id} data-testid="place-card">
              <span className="ppc-name">{guest.name}</span>
              <span className="ppc-table">{table.label}</span>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

export default function ExportBar({ event, solve }: { event: EventView; solve: SolveView | null }) {
  const rows = seatedRows(event, solve);
  if (rows.length === 0) return null;
  return (
    <div className="export-bar" data-testid="export-bar">
      <button type="button" onClick={() => downloadCsv(event, solve)}>
        <Icon name="download" /> Download CSV
      </button>
      <button type="button" onClick={() => window.print()}>
        <Icon name="print" /> Print table cards
      </button>
      {createPortal(<PrintSection event={event} rows={rows} />, document.body)}
    </div>
  );
}
