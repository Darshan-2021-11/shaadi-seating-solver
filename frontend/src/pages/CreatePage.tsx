import { useState, type FormEvent } from "react";
import { api, ApiError } from "../api";
import HallEditor from "../components/HallEditor";
import { DEMO_HALL, MAX_GUESTS, MAX_TOTAL_SEATS, buildTables } from "../lib/hall";
import { fromTables, hallErrors, newKey, nextLabel, toNewTables, type EditTable } from "../lib/hallEdit";
import { maxEndDate, todayUtc } from "../lib/dates";
import { navigate } from "../lib/router";
import { addStoredEvent, setToken } from "../lib/storage";
import MyEvents from "../components/MyEvents";

const MAX_TILES = 200;

function toInt(value: string): number {
  const n = Number.parseInt(value, 10);
  return Number.isNaN(n) ? 0 : n;
}

export const DEMO_EVENT_NAME = "Sharma-Verma Wedding (demo)";

/** The name is empty by default; only the "Try the demo" path (#/new?demo=1) prefills it. */
export default function CreatePage({ demo = false }: { demo?: boolean }) {
  const [name, setName] = useState(demo ? DEMO_EVENT_NAME : "");
  const [touched, setTouched] = useState(false);
  const [tableCount, setTableCount] = useState(DEMO_HALL.tableCount);
  const [seatsPerTable, setSeatsPerTable] = useState(DEMO_HALL.seatsPerTable);
  const [tables, setTables] = useState<EditTable[]>(() => fromTables(buildTables(DEMO_HALL)));
  const [endDate, setEndDate] = useState("");
  const [sending, setSending] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const today = todayUtc();
  const endError =
    endDate !== "" && (endDate < today || endDate > maxEndDate())
      ? "Pick an end date from today up to one year ahead."
      : null;
  const nameLen = name.trim().length;
  const basicError =
    nameLen < 1 || nameLen > 80
      ? "Event name must be 1 to 80 characters."
      : !Number.isInteger(tableCount) || tableCount < 1
        ? "Number of tables must be at least 1."
        : !Number.isInteger(seatsPerTable) || seatsPerTable < 2 || seatsPerTable > 20
          ? "Seats per table must be between 2 and 20."
          : null;
  const validationError = basicError ?? hallErrors(tables)[0] ?? endError;

  /** The quick-start fields resize the grid; edits made on tiles stay until the count or seats change again. */
  function setCount(n: number) {
    setTableCount(n);
    setTables((ts) => {
      const want = Math.max(0, Math.min(n, MAX_TILES));
      if (want <= ts.length) return ts.slice(0, want);
      const next = [...ts];
      while (next.length < want) {
        next.push({ key: newKey(), label: nextLabel(next), capacity: seatsPerTable >= 2 && seatsPerTable <= 20 ? seatsPerTable : 10, warmth: "neutral", accessible: false });
      }
      return next;
    });
  }

  function setSeats(n: number) {
    setSeatsPerTable(n);
    if (n >= 2 && n <= 20) setTables((ts) => ts.map((t) => ({ ...t, capacity: n })));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (validationError || sending) return;
    setSending(true);
    setApiError(null);
    try {
      const res = await api.createEvent({ name: name.trim(), tables: toNewTables(tables), ...(endDate !== "" ? { endDate } : {}) });
      setToken(res.eventId, res.editToken);
      addStoredEvent({
        eventId: res.eventId,
        name: res.event?.name ?? name.trim(),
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
            value={name}
            maxLength={80}
            placeholder="e.g. Sharma-Verma Wedding"
            onBlur={() => setTouched(true)}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Number of tables</span>
          <input
            type="number"
            min={1}
            value={tableCount}
            onChange={(e) => setCount(toInt(e.target.value))}
          />
        </label>
        <label className="field">
          <span>Seats per table</span>
          <input
            type="number"
            min={2}
            max={20}
            value={seatsPerTable}
            onChange={(e) => setSeats(toInt(e.target.value))}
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

      <h3>Hall</h3>
      <HallEditor tables={tables} onChange={(next) => { setTables(next); setTableCount(next.length); }} disabled={sending} />

      {validationError && (touched || nameLen > 0) && <p className="form-error">{validationError}</p>}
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
