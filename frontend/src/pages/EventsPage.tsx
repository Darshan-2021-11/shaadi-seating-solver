import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api";
import { hasDeleteEvent } from "../api/client";
import type { EventView } from "../api/types";
import Icon from "../components/icons";
import { formatDay, formatEpoch, isPast, maxEndDate, todayUtc } from "../lib/dates";
import { getToken, listEvents, removeStoredEvent, setStoredEndDate, type StoredEvent } from "../lib/storage";
import "./EventsPage.css";

type Info = { kind: "loading" } | { kind: "unavailable" } | { kind: "ready"; event: EventView };

function createdText(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { dateStyle: "medium" });
}

function solveText(ev: EventView): string {
  const s = ev.latestSolve;
  if (!s) return "Not seated yet";
  if (s.status === "DONE") return "Seated";
  if (s.status === "RUNNING") return "Seating in progress";
  return "Last solve failed";
}

function EventCard({
  stored,
  busy,
  onDelete,
  onEndDate,
}: {
  stored: StoredEvent;
  busy: boolean;
  onDelete: (ev: StoredEvent) => void;
  /** Reports the event's end date (from the server or after a change) so the page can section it. */
  onEndDate: (eventId: string, endDate: string | null) => void;
}) {
  const [info, setInfo] = useState<Info>({ kind: "loading" });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onEndDateRef = useRef(onEndDate);
  useEffect(() => {
    onEndDateRef.current = onEndDate;
  });

  useEffect(() => {
    let cancelled = false;
    // Lazy per-card fetch; api.getEvent sends this event's stored edit token.
    const hasToken = getToken(stored.eventId) !== null;
    const request: Promise<EventView> = hasToken ? api.getEvent(stored.eventId) : Promise.reject(new Error("no token"));
    request.then(
      (event) => {
        if (cancelled) return;
        setInfo({ kind: "ready", event });
        if (event.endDate !== undefined) onEndDateRef.current(stored.eventId, event.endDate);
      },
      () => !cancelled && setInfo({ kind: "unavailable" }),
    );
    return () => {
      cancelled = true;
    };
  }, [stored.eventId, onEndDateRef]);

  const event = info.kind === "ready" ? info.event : null;
  const endDate = event?.endDate !== undefined ? event.endDate : (stored.endDate ?? null);
  const canChange = typeof api.setEndDate === "function" && info.kind === "ready";

  async function save() {
    if (!api.setEndDate || draft === "" || saving) return;
    setError(null);
    setSaving(true);
    try {
      const next = await api.setEndDate(stored.eventId, getToken(stored.eventId) ?? "", draft);
      setInfo({ kind: "ready", event: { ...(event as EventView), ...next, endDate: next.endDate ?? draft } });
      onEndDate(stored.eventId, next.endDate ?? draft);
      setEditing(false);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not change the end date");
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="ev-card" data-testid="event-card">
      <h3 className="ev-name">{stored.name}</h3>
      <p className="ev-meta">
        <Icon name="calendar" /> Created {createdText(stored.createdAt)}
      </p>
      <p className="ev-meta" data-testid="event-card-info">
        <Icon name="users" />{" "}
        {info.kind === "loading" && "Loading…"}
        {info.kind === "unavailable" && "unavailable"}
        {info.kind === "ready" && `${info.event.guests.length} guests · ${solveText(info.event)}`}
      </p>
      {endDate && (
        <p className="ev-meta" data-testid="event-card-end">
          <Icon name="calendar" /> Ends {formatDay(endDate)}
        </p>
      )}
      {event?.expiresAt !== undefined && (
        <p className="ev-meta ev-deletes" data-testid="event-card-deletes">
          <Icon name="trash" /> Deletes on {formatEpoch(event.expiresAt)}
        </p>
      )}
      {editing && (
        <div className="ev-edit">
          <label className="field ev-edit-field">
            <span>New end date</span>
            <input
              type="date"
              value={draft}
              min={todayUtc()}
              max={maxEndDate()}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <div className="ev-edit-actions">
            <button type="button" className="primary ev-save" disabled={draft === "" || saving} onClick={() => void save()}>
              Save
            </button>
            <button type="button" disabled={saving} onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
          <p className="muted ev-edit-help">All data is deleted 7 days after this date</p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
      <div className="ev-actions">
        <a className="ev-open" href={`#/e/${encodeURIComponent(stored.eventId)}`}>
          Open
        </a>
        {canChange && !editing && (
          <button
            type="button"
            className="ev-change"
            aria-label={`Change end date for ${stored.name}`}
            onClick={() => {
              setDraft(endDate ?? "");
              setError(null);
              setEditing(true);
            }}
          >
            <Icon name="calendar" /> Change end date
          </button>
        )}
        <button
          type="button"
          className="ev-delete"
          disabled={busy}
          aria-label={`Delete ${stored.name}`}
          onClick={() => onDelete(stored)}
        >
          <Icon name="trash" /> Delete
        </button>
      </div>
    </li>
  );
}

export default function EventsPage() {
  const [events, setEvents] = useState<StoredEvent[]>(() => listEvents());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function onEndDate(eventId: string, endDate: string | null) {
    setStoredEndDate(eventId, endDate);
    setEvents((list) => list.map((e) => (e.eventId === eventId && (e.endDate ?? null) !== endDate ? { ...e, endDate } : e)));
  }

  async function onDelete(ev: StoredEvent) {
    if (busy !== null) return;
    if (!window.confirm(`Delete "${ev.name}"? This removes the event and its guests and cannot be undone.`)) return;
    setError(null);
    if (!hasDeleteEvent(api)) {
      setError("Deleting events is not available");
      return;
    }
    setBusy(ev.eventId);
    const drop = () => {
      removeStoredEvent(ev.eventId);
      setEvents((list) => list.filter((e) => e.eventId !== ev.eventId));
    };
    try {
      await api.deleteEvent(ev.eventId, getToken(ev.eventId) ?? "");
      drop();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) drop();
      else setError(err instanceof Error ? err.message : "Could not delete the event");
    } finally {
      setBusy(null);
    }
  }

  const active = events.filter((e) => !isPast(e.endDate));
  const past = events.filter((e) => isPast(e.endDate));
  const card = (ev: StoredEvent) => (
    <EventCard key={ev.eventId} stored={ev} busy={busy !== null} onDelete={(e) => void onDelete(e)} onEndDate={onEndDate} />
  );

  return (
    <section className="events-page" data-testid="events-page" aria-labelledby="events-heading">
      <div className="ev-head">
        <h2 id="events-heading">Your events</h2>
        <a className="ev-new" href="#/new">
          <Icon name="plus" /> New event
        </a>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {events.length === 0 ? (
        <p className="muted">No events in this browser yet.</p>
      ) : (
        <>
          <section className="ev-section" aria-labelledby="ev-active-heading" data-testid="events-active">
            <h3 id="ev-active-heading" className="ev-section-title">
              Active <span className="ev-count">{active.length}</span>
            </h3>
            {active.length === 0 ? <p className="muted">No active events.</p> : <ul className="ev-grid">{active.map(card)}</ul>}
          </section>
          {past.length > 0 && (
            <section className="ev-section" aria-labelledby="ev-past-heading" data-testid="events-past">
              <h3 id="ev-past-heading" className="ev-section-title">
                Past <span className="ev-count">{past.length}</span>
              </h3>
              <ul className="ev-grid">{past.map(card)}</ul>
            </section>
          )}
        </>
      )}
    </section>
  );
}
