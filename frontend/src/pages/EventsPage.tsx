import { SAMPLE_EVENTS, sampleUrl } from "../lib/samples";
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api";
import { hasDeleteEvent } from "../api/client";
import type { EventView } from "../api/types";
import Icon from "../components/icons";
import { formatDay, formatEpoch, isPast, maxEndDate, todayUtc } from "../lib/dates";
import { reportRemoved } from "../lib/notice";
import { navigate } from "../lib/router";
import { getToken, removeStoredEvent, setStoredEndDate, type StoredEvent } from "../lib/storage";
import { useStoredEvents } from "../lib/useStoredEvents";
import "./EventsPage.css";

type Info = { kind: "loading" } | { kind: "unavailable" } | { kind: "network" } | { kind: "ready"; event: EventView };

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
  onGone,
}: {
  stored: StoredEvent;
  busy: boolean;
  onDelete: (ev: StoredEvent) => void;
  /** Reports the event's end date (from the server or after a change) so the page can section it. */
  onEndDate: (eventId: string, endDate: string | null) => void;
  /** The server no longer has this event (404, or 401 for a stored token); the page drops it. */
  onGone: (eventId: string) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [info, setInfo] = useState<Info>({ kind: "loading" });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onEndDateRef = useRef(onEndDate);
  const onGoneRef = useRef(onGone);
  useEffect(() => {
    onEndDateRef.current = onEndDate;
    onGoneRef.current = onGone;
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
      (err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && (err.status === 404 || err.status === 401)) onGoneRef.current(stored.eventId);
        else if (err instanceof ApiError && err.status === 0) setInfo({ kind: "network" });
        else setInfo({ kind: "unavailable" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [stored.eventId, attempt]);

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
        {info.kind === "network" && (
          <>
            Couldn&apos;t reach the server —{" "}
            <button
              type="button"
              className="ev-retry"
              onClick={() => {
                setInfo({ kind: "loading" });
                setAttempt((n) => n + 1);
              }}
            >
              retry
            </button>
          </>
        )}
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
  const events = useStoredEvents();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function onEndDate(eventId: string, endDate: string | null) {
    setStoredEndDate(eventId, endDate);
  }

  function onGone(eventId: string) {
    removeStoredEvent(eventId);
    reportRemoved(1);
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
    <EventCard key={ev.eventId} stored={ev} busy={busy !== null} onDelete={(e) => void onDelete(e)} onEndDate={onEndDate} onGone={onGone} />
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
        <div className="ev-empty" data-testid="events-empty">
          <span className="ev-empty-icon" aria-hidden="true">
            <Icon name="calendar" />
          </span>
          <h3>No events yet</h3>
          <p className="muted">Create an event to build a hall, add guests and get a seating plan.</p>
          <div className="ev-empty-actions">
            <a className="primary ev-empty-cta" href="#/new">
              Create your first event
            </a>
            <button type="button" className="ev-empty-demo" onClick={() => navigate("#/new?demo=1")}>
              Try the demo wedding
            </button>
          </div>
        </div>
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
      <section className="ev-section" aria-labelledby="ev-samples-heading" data-testid="events-samples">
        <h3 id="ev-samples-heading" className="ev-section-title">
          Example events <span className="ev-count">{SAMPLE_EVENTS.length}</span>
        </h3>
        <p className="muted">Real events on this site, solved by the live solver. They open read-only.</p>
        <ul className="ev-grid">
          {SAMPLE_EVENTS.map((s) => (
            <li className="ev-card" key={s.eventId} data-testid="sample-card">
              <h3 className="ev-name">{s.name}</h3>
              <p className="ev-meta">{s.summary}</p>
              <div className="ev-actions">
                <a className="ev-open" href={sampleUrl(s)}>
                  View plan
                </a>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </section>
  );
}
