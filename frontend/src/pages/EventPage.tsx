import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../api";
import type { EventView, SolveView } from "../api/types";
import ConstraintsPanel from "../components/ConstraintsPanel";
import ExportBar from "../components/ExportBar";
import GuestImportPanel from "../components/GuestImportPanel";
import HallPreview from "../components/HallPreview";
import LateRsvpPanel from "../components/LateRsvpPanel";
import ReseatBanner from "../components/ReseatBanner";
import Scoreboard from "../components/Scoreboard";
import SeatingChart from "../components/SeatingChart";
import SolvePanel from "../components/SolvePanel";
import { hasDeleteEvent } from "../api/client";
import "../components/MyEvents.css";
import Icon from "../components/icons";
import Shell, { type NavItem } from "../components/Shell";
import { formatEpoch } from "../lib/dates";
import { navigate, type Section } from "../lib/router";
import { getToken, removeStoredEvent, setStoredEndDate } from "../lib/storage";
import { useReseat, type ReseatOutcome } from "../lib/useReseat";

type LoadState =
  | { kind: "loading" }
  | { kind: "no-key" }
  | { kind: "not-found" }
  | { kind: "error"; message: string }
  | { kind: "ready" };

function errorState(err: unknown): LoadState {
  if (err instanceof ApiError && err.status === 401) return { kind: "no-key" };
  if (err instanceof ApiError && err.status === 404) return { kind: "not-found" };
  return { kind: "error", message: err instanceof Error ? err.message : "Could not load the event" };
}

function tablesUsedText(event: EventView, solve: SolveView | null): string | null {
  if (solve?.status !== "DONE" || !solve.result) return null;
  return `tables used ${solve.result.metrics.tablesUsed} of ${event.tables.length}`;
}

const EMPTY_EVENT: EventView = {
  eventId: "",
  name: "",
  createdAt: "",
  tables: [],
  guests: [],
  guestSummary: null,
  constraints: [],
  latestSolve: null,
};

function NoKey() {
  return (
    <section className="card" role="alert">
      <p>This browser does not hold the edit key for this event. Create a new event.</p>
      <p>
        <a href="#/new">Create a new event</a>
      </p>
    </section>
  );
}

/** First incomplete step: no tables, then no guests, then no rules, else the plan. */
function defaultSection(event: EventView): Section {
  if (event.tables.length === 0) return "hall";
  if (event.guests.length === 0) return "guests";
  if (event.constraints.length === 0) return "rules";
  return "plan";
}

export default function EventPage({
  eventId,
  section: routeSection = null,
}: {
  eventId: string;
  section?: Section | null;
}) {
  const hasToken = getToken(eventId) !== null;
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [event, setEvent] = useState<EventView | null>(null);
  const [solve, setSolve] = useState<SolveView | null>(null);
  const [reseat, setReseat] = useState<ReseatOutcome | null>(null);
  // Re-seat needed: the run id of the plan that was current when the guest list or rules last changed.
  const [staleFor, setStaleFor] = useState<{ runId: string | null } | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const banner = useReseat(
    event ?? EMPTY_EVENT,
    solve,
    setSolve,
    setReseat,
  );
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasToken) return;
    let cancelled = false;
    api.getEvent(eventId).then(
      (ev) => {
        if (cancelled) return;
        setEvent(ev);
        if (ev.endDate !== undefined) setStoredEndDate(eventId, ev.endDate);
        setSolve(ev.latestSolve);
        setState({ kind: "ready" });
      },
      (err: unknown) => {
        if (!cancelled) setState(errorState(err));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [eventId, hasToken]);

  const solveRunId = solve?.runId ?? null;
  const markChanged = useCallback(() => {
    setStaleFor({ runId: solveRunId });
    setDismissed(false);
  }, [solveRunId]);

  const reload = useCallback(() => {
    api.getEvent(eventId).then(
      (ev) => {
        setEvent(ev);
        setState({ kind: "ready" });
      },
      (err: unknown) => setState(errorState(err)),
    );
  }, [eventId]);

  function onDataChanged() {
    markChanged();
    reload();
  }

  async function onDeleteEvent() {
    if (deleting || !event) return;
    if (!window.confirm(`Delete "${event.name}"? This removes the event and its guests and cannot be undone.`)) return;
    setDeleteError(null);
    if (!hasDeleteEvent(api)) {
      setDeleteError("Deleting events is not available");
      return;
    }
    setDeleting(true);
    try {
      await api.deleteEvent(eventId, getToken(eventId) ?? "");
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 404)) {
        setDeleteError(err instanceof Error ? err.message : "Could not delete the event");
        setDeleting(false);
        return;
      }
    }
    removeStoredEvent(eventId);
    navigate("#/");
  }

  async function toggleWarmth(tableId: string) {
    const table = event?.tables.find((t) => t.id === tableId);
    if (!table || !api.setTableWarmth) return;
    try {
      await api.setTableWarmth(eventId, tableId, table.warmth === "warm" ? "neutral" : "warm");
      onDataChanged();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not change the heater");
    }
  }

  if (!hasToken || state.kind === "no-key") {
    return (
      <Shell>
        <NoKey />
      </Shell>
    );
  }
  if (state.kind === "not-found") {
    return (
      <Shell>
        <section className="card" role="alert">
          <p>Event not found</p>
          <p>
            <a href="#/new">Create a new event</a>
          </p>
        </section>
      </Shell>
    );
  }
  if (state.kind === "error") {
    return (
      <Shell>
        <section className="card" role="alert">
          <p>{state.message}</p>
        </section>
      </Shell>
    );
  }
  if (state.kind === "loading" || event === null) {
    return (
      <Shell>
        <section className="card">
          <p className="muted">Loading event…</p>
        </section>
      </Shell>
    );
  }

  const tablesUsed = tablesUsedText(event, solve);
  const outOfDate = staleFor !== null && solve?.status === "DONE" && solve.runId === staleFor.runId;
  const showBanner = !dismissed && (outOfDate || banner.reseating !== null || banner.error !== null);

  const section = routeSection ?? defaultSection(event);
  const planStatus =
    solve?.status === "DONE" ? (outOfDate ? "Out of date" : "Done") : solve?.status === "RUNNING" ? "Running" : "Not run";
  const navItems: NavItem[] = [
    { id: "hall", label: "Hall", icon: "pin", status: String(event.tables.length) },
    { id: "guests", label: "Guests", icon: "users", status: String(event.guests.length) },
    { id: "rules", label: "Rules", icon: "link", status: String(event.constraints.length) },
    { id: "plan", label: "Plan", icon: "check", status: planStatus, alert: planStatus === "Out of date" },
    { id: "rsvp", label: "Late RSVP", icon: "plus" },
    { id: "export", label: "Export", icon: "print" },
  ];

  return (
    <Shell nav={{ eventId, name: event.name, section, items: navItems }}>
      <div className="event-page" data-section={section}>
        <div className="ep-head">
          <h2 className="event-name">{event.name}</h2>
          {event.expiresAt !== undefined && (
            <span className="ep-meta" data-testid="deletes-on">
              <Icon name="calendar" /> Deletes on {formatEpoch(event.expiresAt)}
            </span>
          )}
          <button type="button" className="ep-delete" disabled={deleting} onClick={() => void onDeleteEvent()}>
            <Icon name="trash" /> Delete event
          </button>
        </div>
        {deleteError && (
          <p className="form-error" role="alert">
            {deleteError}
          </p>
        )}
        {showBanner && (
          <ReseatBanner
            reseating={banner.reseating}
            error={banner.error}
            canAct={outOfDate}
            onKeepSeats={() => void banner.keepSeats()}
            onFullSolve={() => void banner.fullSolve()}
            onDismiss={() => setDismissed(true)}
          />
        )}
        {section === "hall" && (
          <section className="card" aria-labelledby="step1-heading">
            <h2 id="step1-heading">Hall</h2>
            <HallPreview tables={event.tables} onToggleWarmth={api.setTableWarmth ? toggleWarmth : undefined} />
          </section>
        )}
        {section === "guests" && <GuestImportPanel event={event} onChanged={reload} />}
        {section === "rules" && <ConstraintsPanel event={event} onChanged={onDataChanged} />}
        {section === "plan" && (
          <>
            <SolvePanel event={event} solve={solve} onSolveChange={setSolve} />
            {tablesUsed && (
              <p className="muted" data-testid="tables-used">
                {tablesUsed}
              </p>
            )}
            <Scoreboard event={event} solve={solve} />
            <SeatingChart
              event={event}
              solve={solve}
              highlight={reseat && solve?.runId === reseat.runId ? { moved: reseat.moved, added: reseat.added } : null}
              outOfDate={outOfDate}
            />
          </>
        )}
        {section === "rsvp" && (
          <LateRsvpPanel
            event={event}
            solve={solve}
            onChanged={onDataChanged}
            onSolveChange={setSolve}
            onReseated={setReseat}
          />
        )}
        {section === "export" && (
          <section className="card" aria-labelledby="export-heading">
            <h2 id="export-heading">Export</h2>
            {solve?.status === "DONE" ? (
              <ExportBar event={event} solve={solve} />
            ) : (
              <p className="muted">Find a seating plan first, then print table cards or download the CSV here.</p>
            )}
          </section>
        )}
      </div>
    </Shell>
  );
}
