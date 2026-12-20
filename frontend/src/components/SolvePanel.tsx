import { useEffect, useRef, useState } from "react";
import { useDemoMode } from "../lib/demoMode";
import { isManual } from "../lib/plan";
import { api, ApiError } from "../api";
import type { EventView, SolveView } from "../api/types";
import "./SolvePanel.css";

const POLL_MS = 1000;
const POLL_LIMIT_MS = 90_000;

function seconds(fromIso: string, toMs: number): number {
  const from = Date.parse(fromIso);
  if (Number.isNaN(from)) return 0;
  return Math.max(0, Math.round((toMs - from) / 1000));
}

export default function SolvePanel({
  event,
  solve,
  onSolveChange,
}: {
  event: EventView;
  solve: SolveView | null;
  onSolveChange: (s: SolveView) => void;
}) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  const onChange = useRef(onSolveChange);

  useEffect(() => {
    onChange.current = onSolveChange;
  }, [onSolveChange]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = null;
    };
  }, []);

  const demo = useDemoMode();
  const running = solve?.status === "RUNNING";

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);

  function poll(eventId: string, runId: string, deadline: number) {
    timer.current = setTimeout(async () => {
      timer.current = null;
      let next: SolveView | null = null;
      try {
        next = await api.getSolve(eventId, runId);
      } catch {
        // transient failure: keep polling until the deadline
      }
      if (!alive.current) return;
      if (next) onChange.current(next);
      if (next && next.status !== "RUNNING") return;
      if (Date.now() >= deadline) {
        setTimedOut(true);
        return;
      }
      poll(eventId, runId, deadline);
    }, POLL_MS);
  }

  async function start() {
    setError(null);
    setTimedOut(false);
    setStarting(true);
    try {
      const s = await api.startSolve(event.eventId);
      if (!alive.current) return;
      setNow(Date.now());
      onChange.current(s);
      if (s.status === "RUNNING") poll(event.eventId, s.runId, Date.now() + POLL_LIMIT_MS);
    } catch (err) {
      if (!alive.current) return;
      setError(err instanceof ApiError ? err.message : "Could not start the solver.");
    } finally {
      if (alive.current) setStarting(false);
    }
  }

  const disabled = event.guests.length === 0 || running || starting;

  return (
    <section className="card" data-testid="solve-panel">
      <h2>Step 4 · Seat them</h2>
      <div className="sp-actions">
        <button type="button" className="primary" onClick={start} disabled={disabled}>
          Find seating plan
        </button>
        {event.guests.length === 0 && <span className="muted">Import guests first.</span>}
      </div>

      {error && (
        <p role="alert" className="sp-error">
          {error}
        </p>
      )}

      {solve && running && !timedOut && (
        <p className="sp-status" aria-live="polite">
          <span className="sp-spinner" aria-hidden="true" />
          {demo ? "Running 4 solvers in parallel on AWS Step Functions…" : "Finding the best seating for your guests…"}{" "}
          {seconds(solve.startedAt, now)}s
        </p>
      )}

      {solve && running && timedOut && (
        <p className="sp-status">
          {demo ? "Still running. Open the execution in the AWS console." : "Still working. Please wait a little longer."}
        </p>
      )}

      {solve?.status === "DONE" && (
        <p className="sp-status sp-done">
          {isManual(solve) ? (
            demo ? "Manual edit" : "Your edited seating"
          ) : solve.result?.solver === "cpsat" ? (
            demo ? "Re-seated with CP-SAT (OR-Tools)" : "Re-seated: your accepted plan"
          ) : demo && solve.result?.solver === "cpsat-fallback" ? (
            <>
              Done in {solve.finishedAt ? seconds(solve.startedAt, Date.parse(solve.finishedAt)) : 0}s · annealing broke a
              rule, CP-SAT fixed it
            </>
          ) : demo ? (
            <>
              Done in {solve.finishedAt ? seconds(solve.startedAt, Date.parse(solve.finishedAt)) : 0}s · best of 4
              runs{` (seed ${solve.result?.bestSeed ?? "?"})`}
            </>
          ) : (
            <>Here&apos;s the best seating we found in {solve.finishedAt ? seconds(solve.startedAt, Date.parse(solve.finishedAt)) : 0}s</>
          )}
        </p>
      )}

      {solve?.status === "FAILED" && (
        <p role="alert" className="sp-error">
          {solve.error?.message ?? "The solver failed."}
        </p>
      )}

      {demo && solve?.consoleUrl && (
        <p>
          <a href={solve.consoleUrl} target="_blank" rel="noopener">
            Open execution in AWS console
          </a>
        </p>
      )}
    </section>
  );
}
