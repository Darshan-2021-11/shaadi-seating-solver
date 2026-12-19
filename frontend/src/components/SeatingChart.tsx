import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { EventView, GuestView, SolveView, TableView, Violation } from "../api/types";
import { buildTableCards, constraintMarks, groupColorMap, NO_GROUP_COLOR, pinnedGuestIds, type Mark } from "../lib/chart";
import Icon from "./icons";
import "./ReseatBanner.css";
import "./SeatingChart.css";
import "./PlanEdit.css";

const MARK_STYLE: Record<Mark, { border: string; title: string }> = {
  apart: { border: "2px solid #ff8a8a", title: "Kept apart" },
  together: { border: "2px solid #60efc2", title: "Kept together" },
};

function TableIcons({ table }: { table: TableView }) {
  return (
    <span className="sc-table-icons">
      {table.warmth === "warm" && (
        <span className="sc-mk sc-mk-warm" title="Warm">
          <Icon name="flame" label="warm" />
        </span>
      )}
      {table.warmth === "draughty" && (
        <span className="sc-mk sc-mk-draughty" title="Draughty">
          <Icon name="wind" label="draughty" />
        </span>
      )}
      {table.accessible && (
        <span className="sc-mk sc-mk-access" title="Wheelchair space">
          <Icon name="wheelchair" label="wheelchair space" />
        </span>
      )}
    </span>
  );
}

export interface ChipHighlight {
  moved: ReadonlySet<string>;
  added: ReadonlySet<string>;
}

/** F6: edit mode. The chart shows `assignment` and `violations` instead of the saved plan's. */
export interface ChartEdit {
  assignment: Record<string, string[]>;
  violations: Violation[];
  /** Guests that cannot be moved (pinned, or in a pinned household). */
  locked: ReadonlySet<string>;
  /** Returns true when the household actually moved. */
  onMove: (guestId: string, tableId: string) => boolean | void;
  /** Enter or Space on a chip: open the table picker. */
  onPick: (guestId: string) => void;
}

/** Pin actions on chips (the Plan page only; the read-only view passes none). */
export interface ChartPin {
  disabled: boolean;
  disabledReason?: string;
  /** Pins the guest at the table they sit at, or unpins when already pinned. */
  onToggle: (guestId: string, tableId: string) => void;
  /** Pin button in the drop popover. */
  onPinHere: (guestId: string, tableId: string) => void;
}

interface ChipEdit {
  locked: boolean;
  onDragStart: (e: React.DragEvent<HTMLLIElement>) => void;
  onDragEnd: () => void;
  onPick: () => void;
  onTouchEnd: (e: React.PointerEvent<HTMLLIElement>) => void;
}

function GuestChip({
  guest,
  color,
  marks,
  pinned,
  status,
  edit,
  pin,
  tableLabel,
  onPin,
}: {
  guest: GuestView;
  color: string;
  marks: Mark[];
  pinned: boolean;
  status: "moved" | "new" | null;
  edit?: ChipEdit;
  pin?: ChartPin;
  tableLabel: string;
  onPin: () => void;
}) {
  const first = marks[0];
  const style: CSSProperties = { "--c": color } as CSSProperties;
  if (first) style.border = MARK_STYLE[first].border;
  const title = marks.length > 0 ? marks.map((m) => MARK_STYLE[m].title).join(" · ") : undefined;
  return (
    <li
      className={status === "moved" ? "sc-chip sc-chip-moved" : status === "new" ? "sc-chip sc-chip-new" : "sc-chip"}
      style={style}
      title={status === "moved" ? "Moved to a different table" : title}
      data-pinned={pinned ? "true" : undefined}
      data-status={status ?? undefined}
      data-guest-id={edit ? guest.id : undefined}
      data-locked={edit?.locked ? "true" : undefined}
      draggable={edit ? !edit.locked : undefined}
      tabIndex={edit ? 0 : undefined}
      onDragStart={edit && !edit.locked ? edit.onDragStart : undefined}
      onDragEnd={edit?.onDragEnd}
      onPointerUp={edit && !edit.locked ? edit.onTouchEnd : undefined}
      onKeyDown={
        edit && !edit.locked
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                edit.onPick();
              }
            }
          : undefined
      }
    >
      <i className="sc-dot" aria-hidden="true" />
      <span>{guest.name}</span>
      {pin ? (
        <button
          type="button"
          className="sc-pin"
          aria-pressed={pinned}
          aria-label={pinned ? `Unpin ${guest.name}` : `Pin ${guest.name} to table ${tableLabel}`}
          title={pin.disabled && pin.disabledReason ? pin.disabledReason : pinned ? "Pinned: click to unpin" : `Pin to table ${tableLabel}`}
          disabled={pin.disabled}
          draggable={false}
          onClick={onPin}
          onKeyDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
        >
          <Icon name="pin" />
        </button>
      ) : (
        pinned && <Icon name="pin" label="pinned" />
      )}
      {edit?.locked && <Icon name="lock" label="locked: pinned household" />}
      {status === "new" && <span className="sc-badge">new</span>}
      {guest.tags.includes("elder") && <Icon name="elder" label="elder" />}
      {guest.tags.includes("wheelchair") && <Icon name="wheelchair" label="wheelchair user" />}
    </li>
  );
}

export default function SeatingChart({
  event,
  solve,
  highlight,
  outOfDate,
  edit,
  toolbar,
  pin,
}: {
  event: EventView;
  solve: SolveView | null;
  highlight?: ChipHighlight | null;
  /** The guest list or rules changed after this plan was made. */
  outOfDate?: boolean;
  edit?: ChartEdit;
  /** Edit-seating controls, shown directly above the table grid. */
  toolbar?: ReactNode;
  pin?: ChartPin;
}) {
  const [dropPrompt, setDropPrompt] = useState<{ guestId: string; tableId: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const dragging = useRef<string | null>(null);
  if (solve?.status !== "DONE" || !solve.result) return null;
  const colors = groupColorMap(event.guests);
  const marks = constraintMarks(event);
  const cards = buildTableCards(
    event,
    edit ? { ...solve.result, assignment: edit.assignment, violations: edit.violations } : solve.result,
  );
  const pins = pinnedGuestIds(event);
  const nameOf = (id: string) => event.guests.find((g) => g.id === id)?.name ?? id;

  function handleMove(guestId: string, tableId: string) {
    if (!edit) return;
    const moved = edit.onMove(guestId, tableId);
    if (moved === false) setDropPrompt(null);
    else if (pin && !pins.has(guestId)) setDropPrompt({ guestId, tableId });
  }

  return (
    <section className={edit ? "card seating-chart sc-edit" : "card seating-chart"} data-testid="seating-chart" aria-labelledby="seating-heading">
      <h2 id="seating-heading">
        Seating plan
        {outOfDate && (
          <span className="out-of-date" data-testid="out-of-date">
            Out of date
          </span>
        )}
      </h2>
      <ul className="sc-legend" aria-label="Legend">
        {Object.entries(colors).map(([group, color]) => (
          <li key={group}>
            <span className="sc-swatch" style={{ background: color }} aria-hidden="true" />
            {group}
          </li>
        ))}
        <li className="sc-legend-sep"><Icon name="flame" /> warm</li>
        <li><Icon name="wind" /> draughty</li>
        <li><Icon name="wheelchair" /> wheelchair space</li>
        <li><Icon name="elder" /> elder</li>
        {pins.size > 0 && (
          <li>
            <Icon name="pin" /> pinned
          </li>
        )}
      </ul>
      <div className="sc-plan" data-testid="plan-grid">
      {toolbar}
      <div className="sc-grid">
        {cards.map(({ table, guests, seated, violationMessages }) => (
          <article
            key={table.id}
            className={
              (violationMessages.length > 0 ? "sc-table sc-table-violation" : "sc-table") +
              (edit && over === table.id ? " sc-table-drop" : "")
            }
            aria-label={`Table ${table.label}`}
            data-table-id={table.id}
            onDragOver={
              edit
                ? (e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (over !== table.id) setOver(table.id);
                  }
                : undefined
            }
            onDragLeave={edit ? () => setOver((o) => (o === table.id ? null : o)) : undefined}
            onDrop={
              edit
                ? (e) => {
                    e.preventDefault();
                    const id = e.dataTransfer.getData("text/plain") || dragging.current;
                    dragging.current = null;
                    setOver(null);
                    if (id) handleMove(id, table.id);
                  }
                : undefined
            }
          >
            <header className="sc-table-header">
              <span className="sc-table-label">{table.label}</span>
              <TableIcons table={table} />
              <span className={seated > table.capacity ? "sc-table-count sc-table-count-over" : "sc-table-count"}>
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
                    pinned={pins.has(g.id)}
                    pin={pin}
                    tableLabel={table.label}
                    onPin={() => pin?.onToggle(g.id, table.id)}
                    status={highlight?.added.has(g.id) ? "new" : highlight?.moved.has(g.id) ? "moved" : null}
                    edit={
                      edit
                        ? {
                            locked: edit.locked.has(g.id),
                            onDragStart: (e) => {
                              dragging.current = g.id;
                              e.dataTransfer.setData("text/plain", g.id);
                              e.dataTransfer.effectAllowed = "move";
                            },
                            onDragEnd: () => {
                              dragging.current = null;
                              setOver(null);
                            },
                            onPick: () => edit.onPick(g.id),
                            // Touch has no HTML5 drag: the table under the finger at release gets the household.
                            onTouchEnd: (e) => {
                              if (e.pointerType !== "touch") return;
                              const el = document.elementFromPoint?.(e.clientX, e.clientY);
                              const tid = el?.closest("[data-table-id]")?.getAttribute("data-table-id");
                              if (tid) handleMove(g.id, tid);
                            },
                          }
                        : undefined
                    }
                  />
                ))}
              </ul>
            )}
            {edit && pin && dropPrompt?.tableId === table.id && guests.some((g) => g.id === dropPrompt.guestId) && (
              <div className="sc-drop-pop" role="group" aria-label="Pin after move">
                <span>{`Pin ${nameOf(dropPrompt.guestId)} here?`}</span>
                <button
                  type="button"
                  className="primary"
                  onClick={() => {
                    const d = dropPrompt;
                    setDropPrompt(null);
                    pin.onPinHere(d.guestId, d.tableId);
                  }}
                >
                  Pin here
                </button>
                <button type="button" onClick={() => setDropPrompt(null)}>
                  Not now
                </button>
              </div>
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
      </div>
    </section>
  );
}
