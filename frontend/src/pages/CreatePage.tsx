import { useState, type FormEvent } from "react";
import { api, ApiError } from "../api";
import HallPreview from "../components/HallPreview";
import {
  buildTables,
  DEMO_HALL,
  MAX_GUESTS,
  MAX_TOTAL_SEATS,
  toggleNumber,
  validateHallForm,
  type HallForm,
} from "../lib/hall";
import { maxEndDate, todayUtc } from "../lib/dates";
import { navigate } from "../lib/router";
import { addStoredEvent, setToken } from "../lib/storage";
import Icon, { type IconName } from "../components/icons";
import MyEvents from "../components/MyEvents";

type ChipKind = "warm" | "draughty" | "accessible";

const CHIP_ROWS: { kind: ChipKind; label: string; icon: IconName }[] = [
  { kind: "warm", label: "Warm (near heaters)", icon: "flame" },
  { kind: "draughty", label: "Draughty (near entrance)", icon: "wind" },
  { kind: "accessible", label: "Wheelchair space", icon: "wheelchair" },
];

function toInt(value: string): number {
  const n = Number.parseInt(value, 10);
  return Number.isNaN(n) ? 0 : n;
}

export default function CreatePage() {
  const [form, setForm] = useState<HallForm>(DEMO_HALL);
  const [endDate, setEndDate] = useState("");
  const [sending, setSending] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const today = todayUtc();
  const endError =
    endDate !== "" && (endDate < today || endDate > maxEndDate())
      ? "Pick an end date from today up to one year ahead."
      : null;
  const validationError = validateHallForm(form) ?? endError;
  const tables = buildTables(form);
  // The total-seat cap bounds the table count: at 2 seats per table, at most MAX_TOTAL_SEATS / 2 tables.
  const chipCount = Math.max(0, Math.min(form.tableCount, Math.floor(MAX_TOTAL_SEATS / 2)));

  function toggle(kind: ChipKind, n: number) {
    setForm((f) => {
      const next = { ...f, [kind]: toggleNumber(f[kind], n) };
      // Warm and draughty are exclusive: selecting one removes the other.
      if (kind === "warm" && next.warm.includes(n)) next.draughty = f.draughty.filter((x) => x !== n);
      if (kind === "draughty" && next.draughty.includes(n)) next.warm = f.warm.filter((x) => x !== n);
      return next;
    });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (validationError || sending) return;
    setSending(true);
    setApiError(null);
    try {
      const res = await api.createEvent({ name: form.name.trim(), tables, ...(endDate !== "" ? { endDate } : {}) });
      setToken(res.eventId, res.editToken);
      addStoredEvent({
        eventId: res.eventId,
        name: res.event?.name ?? form.name.trim(),
        createdAt: res.event?.createdAt ?? new Date().toISOString(),
        endDate: endDate !== "" ? endDate : null,
      });
      navigate(`#/e/${encodeURIComponent(res.eventId)}`);
    } catch (err) {
      setApiError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
      setSending(false);
    }
  }

  return (
    <>
    <MyEvents />
    <form className="card create-page" onSubmit={onSubmit} aria-labelledby="create-heading">
      <h2 id="create-heading">Step 1 · Hall</h2>
      <div className="field-row">
        <label className="field field-wide">
          <span>Event name</span>
          <input
            type="text"
            value={form.name}
            maxLength={80}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Number of tables</span>
          <input
            type="number"
            min={1}
            value={form.tableCount}
            onChange={(e) => setForm({ ...form, tableCount: toInt(e.target.value) })}
          />
        </label>
        <label className="field">
          <span>Seats per table</span>
          <input
            type="number"
            min={2}
            max={20}
            value={form.seatsPerTable}
            onChange={(e) => setForm({ ...form, seatsPerTable: toInt(e.target.value) })}
          />
        </label>
      </div>
      <div className="field-row">
        <label className="field end-date-field">
          <span>
            Event ends on <em className="optional">optional</em>
          </span>
          <input
            type="date"
            value={endDate}
            min={today}
            max={maxEndDate()}
            aria-describedby="end-date-help"
            onChange={(e) => setEndDate(e.target.value)}
          />
        </label>
        <p className="muted end-date-help" id="end-date-help">
          All data is deleted 7 days after this date
        </p>
      </div>
      <p className="muted" data-testid="caps">
        {`Limits: up to ${MAX_GUESTS} guests, up to ${MAX_TOTAL_SEATS} seats total; 2–20 seats per table.`}
      </p>

      {CHIP_ROWS.map((row) => (
        <fieldset key={row.kind} className={`chip-row chip-row-${row.kind}`}>
          <legend>
            <Icon name={row.icon} /> {row.label}
          </legend>
          <div className="chips">
            {Array.from({ length: chipCount }, (_, i) => i + 1).map((n) => {
              const on = form[row.kind].includes(n);
              return (
                <button
                  key={n}
                  type="button"
                  className={on ? `chip chip-on chip-${row.kind}` : "chip"}
                  aria-pressed={on}
                  onClick={() => toggle(row.kind, n)}
                >
                  T{n}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}

      <h3>Hall preview</h3>
      <HallPreview tables={tables} />

      {validationError && <p className="form-error">{validationError}</p>}
      {apiError && (
        <p className="form-error" role="alert">
          {apiError}
        </p>
      )}

      <div className="actions">
        <button type="submit" className="primary" disabled={sending || validationError !== null}>
          Create event
        </button>
      </div>
    </form>
    </>
  );
}
