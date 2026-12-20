import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { ChaosCap, EventView, ReseatPreviewResponse, SolveView } from "../api/types";
import { getToken } from "./storage";

const POLL_MS = 1000;
const POLL_LIMIT_MS = 90_000;

export interface ReseatOutcome {
  runId: string;
  moved: Set<string>;
  added: Set<string>;
  movedCount: number;
  addedCount: number;
}

/** A re-seat preview: the plan is unchanged until it is accepted. `response.solve` is null when no plan was found. */
export interface ReseatPreview {
  response: ReseatPreviewResponse;
  moved: Set<string>;
  added: Set<string>;
}

export const CHAOS_CAPS: ChaosCap[] = [0, 10, 20, 50, null];

export function capLabel(cap: ChaosCap): string {
  return cap === null ? "Unlimited" : String(cap);
}

/** Who sits at a different table in `next` than in `prev`, and who is new. */
export function diffPlans(prev: SolveView | null, next: SolveView): { moved: Set<string>; added: Set<string> } {
  const before = new Map<string, string>();
  for (const [tid, ids] of Object.entries(prev?.result?.assignment ?? {})) for (const id of ids) before.set(id, tid);
  const moved = new Set<string>();
  const added = new Set<string>();
  for (const [tid, ids] of Object.entries(next.result?.assignment ?? {})) {
    for (const id of ids) {
      const was = before.get(id);
      if (was === undefined) added.add(id);
      else if (was !== tid) moved.add(id);
    }
  }
  return { moved, added };
}

/** Starts a solve (keeping seats from the current plan, or a full re-solve), polls it, and reports who moved. */
export function useReseat(
  event: EventView,
  solve: SolveView | null,
  onSolveChange: (s: SolveView) => void,
  onReseated?: (o: ReseatOutcome) => void,
) {
  const [reseating, setReseating] = useState<"keep" | "full" | "preview" | null>(null);
  const [cap, setCap] = useState<ChaosCap>(10);
  const [preview, setPreview] = useState<ReseatPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ReseatOutcome | null>(null);
  const alive = useRef(true);
  const wake = useRef<{ timer: ReturnType<typeof setTimeout>; done: () => void } | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      // Stop a pending poll sleep so no timer outlives the page.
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
          const { moved, added } = diffPlans(prev, s);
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

  // The preview is of one plan: it disappears when a different plan becomes current.
  const livePreview = preview && preview.response.basedOn === (solve?.runId ?? null) ? preview : null;

  /** Chaos Cap re-seat: asks CP-SAT for a plan and shows it as a preview. Nothing is saved. */
  async function previewReseat() {
    if (!solve || solve.status !== "DONE" || !solve.result || !api.reseatPreview) return;
    const prev = solve;
    setError(null);
    setOutcome(null);
    setPreview(null);
    setReseating("preview");
    try {
      const res = await api.reseatPreview(event.eventId, getToken(event.eventId) ?? "", cap);
      if (!alive.current) return;
      const diff = res.solve ? diffPlans(prev, res.solve) : { moved: new Set<string>(), added: new Set<string>() };
      setPreview({ response: res, ...diff });
    } catch (err) {
      if (alive.current) setError(err instanceof Error ? err.message : "Could not preview the re-seat.");
    } finally {
      if (alive.current) setReseating(null);
    }
  }

  async function acceptPreview() {
    const p = livePreview;
    if (!p?.response.solve || !api.acceptReseat) return;
    const prev = solve;
    setError(null);
    try {
      const s = await api.acceptReseat(event.eventId, getToken(event.eventId) ?? "", p.response.solve.runId);
      if (!alive.current) return;
      const { moved, added } = diffPlans(prev, s);
      const o: ReseatOutcome = {
        runId: s.runId,
        moved,
        added,
        movedCount: s.result?.metrics.guestsMoved ?? moved.size,
        addedCount: s.result?.metrics.guestsAdded ?? added.size,
      };
      setPreview(null);
      onSolveChange(s);
      setOutcome(o);
      onReseated?.(o);
    } catch (err) {
      if (alive.current) setError(err instanceof Error ? err.message : "Could not accept the re-seat.");
    }
  }

  return {
    cap,
    setCap,
    preview: livePreview,
    previewReseat,
    acceptPreview,
    discardPreview: () => setPreview(null),
    canPreview: typeof api.reseatPreview === "function",
    reseating,
    error,
    outcome,
    clearOutcome: () => setOutcome(null),
    keepSeats: () => run("keep"),
    fullSolve: () => run("full"),
  };
}
