import { useState } from "react";
import { api, ApiError } from "../api";
import { hasDeleteEvent } from "../api/client";
import { getToken, listEvents, removeStoredEvent, type StoredEvent } from "../lib/storage";
import "./MyEvents.css";

function createdText(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export default function MyEvents() {
  const [events, setEvents] = useState<StoredEvent[]>(() => listEvents());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (events.length === 0 && error === null) return null;

  async function onDelete(ev: StoredEvent) {
    if (busy !== null) return;
    if (!window.confirm(`Delete "${ev.name}"? This removes the event and its guests and cannot be undone.`)) return;
    setError(null);
    if (!hasDeleteEvent(api)) {
      setError("Deleting events is not available");
      return;
    }
    setBusy(ev.eventId);
    try {
      await api.deleteEvent(ev.eventId, getToken(ev.eventId) ?? "");
      removeStoredEvent(ev.eventId);
      setEvents((list) => list.filter((e) => e.eventId !== ev.eventId));
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        // Already gone on the server: drop it locally too.
        removeStoredEvent(ev.eventId);
        setEvents((list) => list.filter((e) => e.eventId !== ev.eventId));
      } else {
        setError(err instanceof Error ? err.message : "Could not delete the event");
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card my-events" data-testid="my-events" aria-labelledby="my-events-heading">
      <h2 id="my-events-heading">My events</h2>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <ul className="me-list">
        {events.map((ev) => (
          <li key={ev.eventId} className="me-row" data-testid="my-event-row">
            <div className="me-info">
              <span className="me-name">{ev.name}</span>
              <span className="me-date muted">{createdText(ev.createdAt)}</span>
            </div>
            <div className="me-actions">
              <a className="me-open" href={`#/e/${encodeURIComponent(ev.eventId)}`}>
                Open
              </a>
              <button
                type="button"
                className="me-delete"
                disabled={busy !== null}
                aria-label={`Delete ${ev.name}`}
                onClick={() => void onDelete(ev)}
              >
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
