import { useEffect, useMemo, useRef, useState } from "react";
import ExportBar from "./ExportBar";
import SharePopover from "./SharePopover";
import { api, ApiError } from "../api";
import { hasDeleteConstraint } from "../api/client";
import type { EvaluateResponse, EventView, SolveView } from "../api/types";
import { pinnedGuestIds } from "../lib/chart";
import {
  householdOf,
  lockedGuestIds,
  moveHousehold,
  sameAssignment,
  toGuestMap,
  toTableMap,
  type GuestAssignment,
} from "../lib/plan";
import { getToken } from "../lib/storage";
import Icon from "./icons";
import Scoreboard from "./Scoreboard";
import SeatingChart, { type ChipHighlight } from "./SeatingChart";
import Select from "./Select";
import SolvePanel from "./SolvePanel";
import "./PlanEdit.css";

export const EVALUATE_DEBOUNCE_MS = 300;

/** Plan section: solver panel, scoreboard, seating chart, and "Edit seating" with a live score. */
export default function PlanSection({
  event,
  solve,
  onSolveChange,
  highlight,
  outOfDate,
  tablesUsed,
  onConstraintsChanged,
  previewing = false,
}: {
  event: EventView;
  solve: SolveView | null;
  onSolveChange: (s: SolveView) => void;
  highlight: ChipHighlight | null;
  outOfDate: boolean;
  tablesUsed: string | null;
  /** Pins were added or removed. Reload the event only: a pin where the guest already sits leaves the plan as it is. */
  onConstraintsChanged?: () => void;
  /** `solve` is an unsaved re-seat preview: no editing or exporting until it is accepted. */
  previewing?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [base, setBase] = useState<GuestAssignment>({});
  const [draft, setDraft] = useState<GuestAssignment>({});
  const [history, setHistory] = useState<GuestAssignment[]>([]);
  const [live, setLive] = useState<EvaluateResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pickFor, setPickFor] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const seq = useRef(0);
  const pickRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);

  const done = solve?.status === "DONE" && solve.result !== null;
  const canEdit = typeof api.evaluatePlan === "function" && done && !previewing;
  const planMap = useMemo(() => (done && solve?.result ? toGuestMap(solve.result.assignment) : {}), [done, solve]);
  const complete = event.guests.length > 0 && event.guests.every((g) => planMap[g.id] !== undefined);
  const locked = useMemo(() => lockedGuestIds(event, pinnedGuestIds(event)), [event]);
  const dirty = editing && !sameAssignment(draft, base);

  // Leaving edit mode when the saved plan is replaced (a new solve or a reload).
  const runId = solve?.runId ?? null;
  const [seenRun, setSeenRun] = useState(runId);
  if (seenRun !== runId) {
    setSeenRun(runId);
    setEditing(false);
    setPickFor(null);
  }

  // Debounced live score: one evaluate call 300 ms after the last move.
  useEffect(() => {
    if (!editing) return;
    if (sameAssignment(draft, base)) {
      seq.current += 1;
      return;
    }
    const mine = ++seq.current;
    const timer = setTimeout(() => {
      const evaluate = api.evaluatePlan;
      if (!evaluate) return;
      evaluate.call(api, event.eventId, getToken(event.eventId) ?? "", draft).then(
        (res) => {
          if (seq.current === mine) {
            setLive(res);
            setError(null);
          }
        },
        (err: unknown) => {
          if (seq.current === mine) setError(err instanceof ApiError ? err.message : "Could not update the score.");
        },
      );
    }, EVALUATE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [draft, base, editing, event.eventId]);

  useEffect(() => {
    if (pickFor) pickRef.current?.querySelector("button")?.focus();
  }, [pickFor]);

  function startEdit() {
    setBase(planMap);
    setDraft(planMap);
    setHistory([]);
    setLive(null);
    setError(null);
    setNotice(null);
    setEditing(true);
  }

  function stop() {
    seq.current += 1;
    setEditing(false);
    setPickFor(null);
    setLive(null);
    setHistory([]);
    setNotice(null);
  }

  function move(guestId: string, tableId: string): boolean {
    const guest = event.guests.find((g) => g.id === guestId);
    if (locked.has(guestId)) {
      setNotice(`${guest?.name ?? "This guest"} is pinned, so their household stays at its table.`);
      return false;
    }
    const next = moveHousehold(event, draft, guestId, tableId);
    if (next === draft) return false;
    const unit = householdOf(event, guestId);
    const table = event.tables.find((t) => t.id === tableId);
    setHistory((h) => [...h, draft]);
    setDraft(next);
    setNotice(
      unit.length > 1
        ? `Moved ${guest?.name ?? "guest"} and ${unit.length - 1} household member${unit.length > 2 ? "s" : ""} to table ${table?.label ?? tableId}.`
        : `Moved ${guest?.name ?? "guest"} to table ${table?.label ?? tableId}.`,
    );
    return true;
  }

  function undo() {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setDraft(prev);
    setNotice("Undid the last move.");
  }

  async function save(): Promise<boolean> {
    setSaving(true);
    setError(null);
    try {
      const s = await api.startSolve(event.eventId, { manualAssignment: draft });
      if (s.status === "FAILED") {
        setError(s.error?.message ?? "Could not save the plan.");
        return false;
      }
      stop();
      onSolveChange(s);
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save the plan.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  const pinByGuest = useMemo(
    () => new Map(event.constraints.filter((c) => c.kind === "PIN").map((c) => [c.guestIds[0], c.id])),
    [event.constraints],
  );

  async function pinOrUnpin(guestId: string, tableId: string) {
    const existing = pinByGuest.get(guestId);
    setPinBusy(true);
    setToast(null);
    try {
      if (existing !== undefined) {
        if (!hasDeleteConstraint(api)) throw new Error("Removing pins is not available");
        await api.deleteConstraint(event.eventId, existing);
      } else {
        if (!api.pinGuest) throw new Error("Pinning guests is not available");
        await api.pinGuest(event.eventId, getToken(event.eventId) ?? "", guestId, tableId);
      }
      onConstraintsChanged?.();
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Could not change the pin.");
    } finally {
      setPinBusy(false);
    }
  }

  // ASSUMPTION: "Pin here" after a drop saves the edited plan first, then pins at that table.
  // Pins from a chip button while moves are unsaved are disabled until the plan is saved.
  async function pinHere(guestId: string, tableId: string) {
    if (dirty && !(await save())) return;
    await pinOrUnpin(guestId, tableId);
  }

  const pinProps =
    typeof api.pinGuest === "function"
      ? {
          disabled: pinBusy || saving || dirty,
          disabledReason: dirty ? "Save the plan first, then pin" : undefined,
          onToggle: (g: string, t: string) => void pinOrUnpin(g, t),
          onPinHere: (g: string, t: string) => void pinHere(g, t),
        }
      : undefined;

  function closePick(focusId: string | null) {
    setPickFor(null);
    if (focusId) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-guest-id="${focusId}"]`)?.focus());
  }

  const shown: SolveView | null = useMemo(() => {
    if (!editing || !solve?.result) return solve;
    const result = { ...solve.result, assignment: toTableMap(event, draft) };
    if (live && dirty) {
      result.score = live.score;
      result.violations = live.violations;
      result.hardViolations = live.violations.length;
      result.metrics = live.metrics;
    }
    return { ...solve, result };
  }, [editing, solve, event, draft, live, dirty]);

  const counts: Record<string, number> = {};
  for (const tid of Object.values(draft)) counts[tid] = (counts[tid] ?? 0) + 1;
  const picking = pickFor ? event.guests.find((g) => g.id === pickFor) : undefined;
  const moved = useMemo(
    () => new Set(Object.keys(draft).filter((id) => draft[id] !== base[id])),
    [draft, base],
  );

  const toolbar = canEdit ? (
    <>
      <div className="pe-row pe-sticky" data-testid="plan-edit-bar" role="toolbar" aria-label="Edit seating">
        {!editing ? (
          <>
            <button type="button" onClick={startEdit} disabled={!complete || outOfDate}>
              <Icon name="edit" /> Edit seating
            </button>
            {(!complete || outOfDate) && <span className="pe-hint">Re-seat after the guest list or rules change, then edit.</span>}
          </>
        ) : (
          <>
            <button type="button" className="primary" onClick={() => void save()} disabled={saving || !dirty}>
              Save plan
            </button>
            <button type="button" onClick={stop} disabled={saving}>
              Discard
            </button>
            <button type="button" onClick={undo} disabled={saving || history.length === 0}>
              <Icon name="undo" /> Undo last move
            </button>
          </>
        )}
      </div>
      {editing && (
        <div className="pe-extra">
          <p className="pe-hint">
            <Icon name="drag" /> Drag a guest to another table. A guest moves with their whole household, so
            families stay together. Keyboard: focus a guest and press Enter. Pinned guests are locked.
          </p>
          {picking && (
            <div className="pe-pick" ref={pickRef}>
              <Select
                label={`Move ${picking.name}'s household to`}
                value=""
                placeholder="Choose a table"
                options={event.tables.map((t) => ({
                  value: t.id,
                  label: t.label,
                  hint: `${counts[t.id] ?? 0}/${t.capacity}`,
                }))}
                onChange={(tid) => {
                  move(picking.id, tid);
                  closePick(picking.id);
                }}
              />
              <button type="button" onClick={() => closePick(picking.id)}>
                Cancel
              </button>
            </div>
          )}
          <p className="pe-notice" role="status" aria-live="polite">
            {notice}
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </>
  ) : undefined;

  return (
    <>
      <SolvePanel event={event} solve={solve} onSolveChange={onSolveChange} />
      {tablesUsed && (
        <p className="muted" data-testid="tables-used">
          {tablesUsed}
        </p>
      )}
      {toast && (
        <div className="pe-toast" role="alert" data-testid="pin-toast">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss message">
            <Icon name="x" />
          </button>
        </div>
      )}
      <Scoreboard event={event} solve={shown} editing={editing} />
      <SeatingChart
        event={event}
        solve={shown}
        highlight={editing ? { moved, added: new Set() } : highlight}
        outOfDate={outOfDate}
        toolbar={toolbar}
        pin={pinProps}
        edit={
          editing && shown?.result
            ? {
                assignment: shown.result.assignment,
                violations: shown.result.violations,
                locked,
                onMove: move,
                onPick: setPickFor,
              }
            : undefined
        }
      />
      {done && solve && !previewing && (
        <section className="card" data-testid="plan-actions" aria-label="Plan actions">
          <ExportBar event={event} solve={solve} barRef={actionsRef}>
            <SharePopover eventId={event.eventId} anchorRef={actionsRef} />
          </ExportBar>
        </section>
      )}
    </>
  );
}
