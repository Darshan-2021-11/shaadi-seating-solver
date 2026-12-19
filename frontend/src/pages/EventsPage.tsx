import { useEffect, useState } from "react";
import { api, ApiError } from "../api";
import { hasDeleteEvent } from "../api/client";
import type { EventView } from "../api/types";
import Icon from "../components/icons";
import { getToken, listEvents, removeStoredEvent, type StoredEvent } from "../lib/storage";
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
}: {
  stored: StoredEvent;
  busy: boolean;
  onDelete: (ev: StoredEvent) => void;
}) {
  const [info, setInfo] = useState<Info>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    // Lazy per-card fetch; api.getEvent sends this event's stored edit token.
    const hasToken = getToken(stored.eventId) !== null;
    const request: Promise<EventView> = hasToken ? api.getEvent(stored.eventId) : Promise.reject(new Error("no token"));
    request.then(
      (event) => !cancelled && setInfo({ kind: "ready", event }),
      () => !cancelled && setInfo({ kind: "unavailable" }),
    );
    return () => {
      cancelled = true;
    };
  }, [stored.eventId]);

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
      <div className="ev-actions">
        <a className="ev-open" href={`#/e/${encodeURIComponent(stored.eventId)}`}>
          Open
        </a>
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
        <ul className="ev-grid">
          {events.map((ev) => (
            <EventCard key={ev.eventId} stored={ev} busy={busy !== null} onDelete={(e) => void onDelete(e)} />
          ))}
        </ul>
      )}
    </section>
  );
}
