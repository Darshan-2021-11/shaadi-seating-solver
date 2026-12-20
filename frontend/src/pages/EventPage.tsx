import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api";
import type { EventView, SolveView } from "../api/types";
import ConstraintsPanel from "../components/ConstraintsPanel";
import GuestsSection from "../components/GuestsSection";
import HallSection from "../components/HallSection";
import ReseatBanner from "../components/ReseatBanner";
import ReseatPreviewCard from "../components/ReseatPreviewCard";
import PlanSection from "../components/PlanSection";
import { hasDeleteEvent, isTimeout } from "../api/client";
import "../components/MyEvents.css";
import Icon from "../components/icons";
import Shell, { type NavItem } from "../components/Shell";
import { formatEpoch } from "../lib/dates";
import { reportRemoved } from "../lib/notice";
import { navigate, type Section } from "../lib/router";
import { getStaleRun, getToken, removeStoredEvent, setStaleRun, setStoredEndDate } from "../lib/storage";
import { useReseat, type ReseatOutcome } from "../lib/useReseat";

type LoadState =
  | { kind: "loading" }
  | { kind: "no-key" }
  | { kind: "gone" }
  | { kind: "network"; timeout: boolean }
  | { kind: "error"; message: string }
  | { kind: "ready" };

function errorState(err: unknown): LoadState {
  // 404, or 401 for a stored token that no longer matches: the event is gone (deleted or expired).
  if (err instanceof ApiError && (err.status === 401 || err.status === 404)) return { kind: "gone" };
  if (err instanceof ApiError && err.status === 0) return { kind: "network", timeout: isTimeout(err) };
  return { kind: "error", message: err instanceof Error ? err.message : "Could not load the event" };
}

function reseatResultText(moved: number, added: number): string {
  const m = moved === 0 ? "No one moved" : `${moved} ${moved === 1 ? "guest" : "guests"} moved`;
  return `${m}, ${added} added`;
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
  // Persisted per event so it survives a reload; cleared when a different plan becomes current.
  const [staleRun, setStaleRunState] = useState<string | null>(() => getStaleRun(eventId));
  const [dismissed, setDismissed] = useState(false);
  const [noticeDismissed, setNoticeDismissed] = useState<string | null>(null);
  const banner = useReseat(
    event ?? EMPTY_EVENT,
    solve,
    setSolve,
    setReseat,
  );
  const [attempt, setAttempt] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!hasToken) return; // the render below shows the "no edit key" message, never "loading"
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
  }, [eventId, hasToken, attempt]);

  const gone = state.kind === "gone";
  useEffect(() => {
    if (!gone) return;
    removeStoredEvent(eventId);
    reportRemoved(1);
    navigate("#/events");
  }, [gone, eventId]);

  const solveRunId = solve?.runId ?? null;
  const solveDone = solve?.status === "DONE";
  const markChanged = useCallback(() => {
    if (!solveDone || solveRunId === null) return; // no plan yet: nothing is out of date
    setStaleRunState(solveRunId);
    setStaleRun(eventId, solveRunId);
    setDismissed(false);
  }, [solveDone, solveRunId, eventId]);

  useEffect(() => {
    if (staleRun !== null && solveDone && solveRunId !== null && solveRunId !== staleRun) {
      setStaleRun(eventId, null); // the state value is ignored from now on: it no longer matches the current plan
    }
  }, [staleRun, solveDone, solveRunId, eventId]);

  // No setState after unmount (or after the route moved to another event).
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const reload = useCallback(() => {
    api.getEvent(eventId).then(
      (ev) => {
        if (!mounted.current) return;
        setEvent(ev);
        setState({ kind: "ready" });
      },
      (err: unknown) => {
        if (mounted.current) setState(errorState(err));
      },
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

  if (!hasToken || state.kind === "no-key") {
    return (
      <Shell>
        <NoKey />
      </Shell>
    );
  }
  if (state.kind === "gone") return null;
  if (state.kind === "network") {
    return (
      <Shell>
        <section className="card" role="alert">
          <p>{state.timeout ? "The server took too long to respond." : "Couldn't reach the server."}</p>
          <p>
            <button
              type="button"
              onClick={() => {
                setState({ kind: "loading" });
                setAttempt((n) => n + 1);
              }}
            >
              Retry
            </button>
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
  const outOfDate = staleRun !== null && solve?.status === "DONE" && solve.runId === staleRun;
  const showBanner = !dismissed && (outOfDate || banner.reseating !== null || banner.error !== null);

  const previewPlan = banner.preview?.response.solve ?? null;
  // The chart and scoreboard read DONE plans, so a preview is shown as one while it is only a preview.
  const shownSolve: SolveView | null = previewPlan ? { ...previewPlan, status: "DONE" } : solve;
  const shownHighlight = previewPlan
    ? { moved: banner.preview!.moved, added: banner.preview!.added }
    : reseat && solve?.runId === reseat.runId
      ? { moved: reseat.moved, added: reseat.added }
      : null;

  const section = routeSection ?? defaultSection(event);
  const planStatus =
    solve?.status === "DONE" ? (outOfDate ? "Out of date" : "Done") : solve?.status === "RUNNING" ? "Running" : "Not run";
  const navItems: NavItem[] = [
    { id: "hall", label: "Hall", icon: "pin", status: String(event.tables.length) },
    { id: "guests", label: "Guests", icon: "users", status: String(event.guests.length) },
    { id: "rules", label: "Rules", icon: "link", status: String(event.constraints.length) },
    { id: "plan", label: "Plan", icon: "check", status: planStatus, alert: planStatus === "Out of date" },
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
            variant="toast"
            reseating={banner.reseating}
            error={banner.error}
            canAct={outOfDate}
            onKeepSeats={() => void banner.keepSeats()}
            onFullSolve={() => void banner.fullSolve()}
            onDismiss={() => setDismissed(true)}
            cap={banner.cap}
            onCapChange={banner.setCap}
            onPreview={banner.canPreview ? () => void banner.previewReseat() : undefined}
          />
        )}
        {section === "plan" && outOfDate && (
          <ReseatBanner
            variant="inline"
            showActions={!showBanner}
            reseating={banner.reseating}
            error={null}
            canAct={outOfDate}
            onKeepSeats={() => void banner.keepSeats()}
            onFullSolve={() => void banner.fullSolve()}
            onDismiss={() => undefined}
            cap={banner.cap}
            onCapChange={banner.setCap}
            onPreview={banner.canPreview ? () => void banner.previewReseat() : undefined}
          />
        )}
        {banner.preview && (
          <ReseatPreviewCard
            preview={banner.preview}
            current={solve}
            onAccept={() => void banner.acceptPreview()}
            onDiscard={banner.discardPreview}
          />
        )}
        {section === "plan" && reseat && solve?.runId === reseat.runId && noticeDismissed !== reseat.runId && (
          <div className="rb rb-inline rb-result" role="status" data-testid="reseat-result">
            <Icon name="check" className="rb-icon" />
            <p className="rb-text">{reseatResultText(reseat.movedCount, reseat.addedCount)}</p>
            <button type="button" className="rb-btn rb-full" onClick={() => setNoticeDismissed(reseat.runId)}>
              Dismiss
            </button>
          </div>
        )}
        {section === "hall" && <HallSection event={event} onSaved={onDataChanged} />}
        {section === "guests" && <GuestsSection event={event} onChanged={onDataChanged} />}
        {section === "rules" && <ConstraintsPanel event={event} onChanged={onDataChanged} />}
        {section === "plan" && (
          <PlanSection
            event={event}
            solve={shownSolve}
            onSolveChange={setSolve}
            highlight={shownHighlight}
            previewing={previewPlan !== null}
            outOfDate={outOfDate && previewPlan === null}
            tablesUsed={previewPlan ? tablesUsedText(event, shownSolve) : tablesUsed}
            onConstraintsChanged={reload}
          />
        )}
      </div>
    </Shell>
  );
}
