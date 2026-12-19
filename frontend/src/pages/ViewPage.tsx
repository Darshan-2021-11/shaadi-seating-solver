import { useEffect, useState } from "react";
import { api, ApiError } from "../api";
import type { EventView, SolveView } from "../api/types";
import ExportBar from "../components/ExportBar";
import HallPreview from "../components/HallPreview";
import Scoreboard from "../components/Scoreboard";
import SeatingChart from "../components/SeatingChart";
import "../components/PlanEdit.css";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; event: EventView; solve: SolveView | null };

function message(err: unknown): string {
  if (err instanceof ApiError && err.status === 401) return "This link is no longer valid.";
  if (err instanceof ApiError && err.status === 404) return "Event not found.";
  return err instanceof Error ? err.message : "Could not load the plan.";
}

/** F4: read-only page for a share link. No edit token is read or stored; only the view token from the URL is sent. */
export default function ViewPage({ eventId, token }: { eventId: string; token: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    if (!token) return;
    const auth = { viewToken: token };
    (async () => {
      const event = await api.getEvent(eventId, auth);
      let solve = event.latestSolve;
      if (api.getLatestSolve) {
        try {
          solve = await api.getLatestSolve(eventId, auth);
        } catch (err) {
          if (!(err instanceof ApiError && err.status === 404)) throw err;
          solve = null;
        }
      }
      if (!cancelled) setState({ kind: "ready", event, solve });
    })().catch((err: unknown) => {
      if (!cancelled) setState({ kind: "error", message: message(err) });
    });
    return () => {
      cancelled = true;
    };
  }, [eventId, token]);

  if (!token) {
    return (
      <div className="app view-page">
        <section className="card" role="alert">
          <p>This link is no longer valid.</p>
        </section>
      </div>
    );
  }
  if (state.kind === "loading") {
    return (
      <div className="app view-page">
        <p className="muted">Loading the seating plan…</p>
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div className="app view-page">
        <section className="card" role="alert">
          <p>{state.message}</p>
        </section>
      </div>
    );
  }
  const { event, solve } = state;
  return (
    <div className="app view-page" data-testid="view-page">
      <header className="view-head">
        <h1 className="event-name">{event.name}</h1>
        <span className="view-tag">Read-only view</span>
      </header>
      <section className="card" aria-labelledby="view-hall-heading">
        <h2 id="view-hall-heading">Hall</h2>
        <HallPreview tables={event.tables} />
      </section>
      {solve?.status === "DONE" ? (
        <>
          <Scoreboard event={event} solve={solve} />
          <SeatingChart event={event} solve={solve} />
          <section className="card" aria-labelledby="view-export-heading">
            <h2 id="view-export-heading">Export</h2>
            <ExportBar event={event} solve={solve} />
          </section>
        </>
      ) : (
        <section className="card">
          <p className="muted">There is no seating plan to show yet. Check back later.</p>
        </section>
      )}
    </div>
  );
}
