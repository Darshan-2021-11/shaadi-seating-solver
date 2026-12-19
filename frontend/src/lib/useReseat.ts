import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { EventView, SolveView } from "../api/types";

const POLL_MS = 1000;
const POLL_LIMIT_MS = 90_000;

export interface ReseatOutcome {
  runId: string;
  moved: Set<string>;
  added: Set<string>;
  movedCount: number;
  addedCount: number;
}


/** Starts a solve (keeping seats from the current plan, or a full re-solve), polls it, and reports who moved. */
export function useReseat(
  event: EventView,
  solve: SolveView | null,
  onSolveChange: (s: SolveView) => void,
  onReseated?: (o: ReseatOutcome) => void,
) {
  const [reseating, setReseating] = useState<"keep" | "full" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ReseatOutcome | null>(null);
  const alive = useRef(true);
  const wake = useRef<{ timer: ReturnType<typeof setTimeout>; done: () => void } | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      // T33: stop a pending poll sleep so no timer outlives the page.
      if (wake.current) {
        clearTimeout(wake.current.timer);
        wake.current.done();
        wake.current = null;
      }
    };
  }, []);

  function sleep(ms: number): Promise<void> {
    return new Promise((done) => {
      wake.current = { timer: setTimeout(() => { wake.current = null; done(); }, ms), done };
    });
  }

  async function run(mode: "keep" | "full") {
    if (!solve || solve.status !== "DONE" || !solve.result) return;
    const prev = solve;
    setError(null);
    setOutcome(null);
    setReseating(mode);
    try {
      let s = await api.startSolve(event.eventId, mode === "keep" ? { keepSeatsFrom: prev.runId } : undefined);
      onSolveChange(s);
      const deadline = Date.now() + POLL_LIMIT_MS;
      while (alive.current && s.status === "RUNNING" && Date.now() < deadline) {
        await sleep(POLL_MS);
        if (!alive.current) return;
        try {
          s = await api.getSolve(event.eventId, s.runId);
        } catch {
          // transient: keep polling
        }
        if (alive.current) onSolveChange(s);
      }
      if (!alive.current) return;
      if (s.status === "FAILED") {
        setError(s.error?.message ?? "The solver failed.");
      } else if (s.status === "DONE" && s.result) {
        if (mode === "keep") {
          const before = new Map<string, string>();
          for (const [tid, ids] of Object.entries(prev.result?.assignment ?? {})) for (const id of ids) before.set(id, tid);
          const moved = new Set<string>();
          const added = new Set<string>();
          for (const [tid, ids] of Object.entries(s.result.assignment)) {
            for (const id of ids) {
              const was = before.get(id);
              if (was === undefined) added.add(id);
              else if (was !== tid) moved.add(id);
            }
          }
          const o: ReseatOutcome = {
            runId: s.runId,
            moved,
            added,
            movedCount: s.result.metrics.guestsMoved ?? moved.size,
            addedCount: s.result.metrics.guestsAdded ?? added.size,
          };
          setOutcome(o);
          onReseated?.(o);
        }
      } else {
        setError("Still working. Please try again in a moment.");
      }
    } catch (err) {
      if (alive.current) setError(err instanceof Error ? err.message : "Could not start the solver.");
    } finally {
      if (alive.current) setReseating(null);
    }
  }

  return {
    reseating,
    error,
    outcome,
    clearOutcome: () => setOutcome(null),
    keepSeats: () => run("keep"),
    fullSolve: () => run("full"),
  };
}
