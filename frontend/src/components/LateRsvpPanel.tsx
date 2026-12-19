import { useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError } from "../api";
import type { EventView, GuestRow, SolveView, Tag } from "../api/types";
import { parseRsvpCsv, toRow } from "../lib/rsvpRows";
import { getToken } from "../lib/storage";
import GuestPicker from "./GuestPicker";
import Icon from "./icons";
import "./LateRsvpPanel.css";

const POLL_MS = 1000;
const POLL_LIMIT_MS = 90_000;
const NEW_GROUP = "__new__";

interface Draft {
  key: number;
  name: string;
  household: string;
  group: string;
  newGroup: string;
  elder: boolean;
  wheelchair: boolean;
}

export interface ReseatOutcome {
  runId: string;
  moved: Set<string>;
  added: Set<string>;
  movedCount: number;
  addedCount: number;
}

function blank(key: number): Draft {
  return { key, name: "", household: "", group: "", newGroup: "", elder: false, wheelchair: false };
}

function describe(c: EventView["constraints"][number], nameOf: (id: string) => string, tableLabel: (id: string) => string): string {
  const [x, y] = c.guestIds;
  if (c.kind === "PIN") return `Pinned: ${nameOf(x)} → ${tableLabel(c.tableId ?? "")}`;
  const word = c.kind === "APART" ? "Keep apart" : "Keep together";
  return `${word}: ${nameOf(x)} ↔ ${nameOf(y ?? "")}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export default function LateRsvpPanel({
  event,
  solve,
  onChanged,
  onSolveChange,
  onReseated,
}: {
  event: EventView;
  solve: SolveView | null;
  onChanged: () => void;
  onSolveChange: (s: SolveView) => void;
  onReseated: (o: ReseatOutcome) => void;
}) {
  const [mode, setMode] = useState<"form" | "csv">("form");
  const [drafts, setDrafts] = useState<Draft[]>([blank(1)]);
  const nextKey = useRef(2);
  const [csv, setCsv] = useState("");
  const [leaving, setLeaving] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ added: number; removed: number; rules: string[] } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [reseating, setReseating] = useState(false);
  const [reseatError, setReseatError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<ReseatOutcome | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const groups = useMemo(
    () => [...new Set(event.guests.map((g) => g.group).filter((g): g is string => g !== null))].sort(),
    [event.guests],
  );
  const sorted = useMemo(() => [...event.guests].sort((a, b) => a.name.localeCompare(b.name)), [event.guests]);
  const available = useMemo(() => sorted.filter((g) => !leaving.includes(g.id)), [sorted, leaving]);
  const nameOf = (id: string) => event.guests.find((g) => g.id === id)?.name ?? id;
  const tableLabel = (id: string) => event.tables.find((t) => t.id === id)?.label ?? id;

  if (solve === null || event.guests.length === 0) return null;

  function patch(key: number, p: Partial<Draft>) {
    setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...p } : d)));
  }

  function collectRows(): GuestRow[] {
    if (mode === "csv") return parseRsvpCsv(csv);
    return drafts
      .filter((d) => d.name.trim() !== "")
      .map((d) => {
        const tags = new Set<Tag>();
        if (d.elder) tags.add("elder");
        if (d.wheelchair) tags.add("wheelchair");
        const group = d.group === NEW_GROUP ? d.newGroup : d.group;
        return toRow(d.name, d.household, group, tags);
      });
  }

  async function onUpdate() {
    setError(null);
    setResult(null);
    let rows: GuestRow[];
    try {
      rows = collectRows();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read those rows");
      return;
    }
    if (rows.length === 0 && leaving.length === 0) {
      setError("Add at least one guest, or pick someone who is not coming.");
      return;
    }
    if (!api.rsvp) {
      setError("Updating the guest list is not available");
      return;
    }
    setBusy(true);
    try {
      const res = await api.rsvp(event.eventId, getToken(event.eventId) ?? "", { add: rows, remove: leaving });
      if (!alive.current) return;
      const rules = res.removedConstraints.map((id) => {
        const c = event.constraints.find((x) => x.id === id);
        return c ? describe(c, nameOf, tableLabel) : id;
      });
      setResult({ added: res.added.length, removed: res.removed.length, rules });
      setDirty(true);
      setOutcome(null);
      setDrafts([blank(nextKey.current++)]);
      setCsv("");
      setLeaving([]);
      onChanged();
    } catch (err) {
      if (alive.current) setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not update the guest list");
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  async function onReseat() {
    if (!solve || solve.status !== "DONE" || !solve.result) return;
    const prev = solve;
    setReseatError(null);
    setReseating(true);
    try {
      let s = await api.startSolve(event.eventId, { keepSeatsFrom: prev.runId });
      onSolveChange(s);
      const deadline = Date.now() + POLL_LIMIT_MS;
      while (alive.current && s.status === "RUNNING" && Date.now() < deadline) {
        await sleep(POLL_MS);
        try {
          s = await api.getSolve(event.eventId, s.runId);
        } catch {
          // transient: keep polling
        }
        if (alive.current) onSolveChange(s);
      }
      if (!alive.current) return;
      if (s.status === "FAILED") {
        setReseatError(s.error?.message ?? "The solver failed.");
      } else if (s.status === "DONE" && s.result) {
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
        setDirty(false);
        onReseated(o);
      } else {
        setReseatError("Still working. Please try again in a moment.");
      }
    } catch (err) {
      if (alive.current) setReseatError(err instanceof Error ? err.message : "Could not start the solver.");
    } finally {
      if (alive.current) setReseating(false);
    }
  }

  const canReseat = solve.status === "DONE" && !reseating && !busy;

  return (
    <section className="card lr" data-testid="late-rsvp" aria-labelledby="lr-heading">
      <h2 id="lr-heading">A family RSVP&apos;d late?</h2>
      <p className="muted lr-intro">
        Add the new guests or mark who is not coming. Everyone else keeps their seat where possible.
      </p>

      <div className="lr-modes" role="group" aria-label="How to add guests">
        <button type="button" className={mode === "form" ? "lr-mode is-on" : "lr-mode"} aria-pressed={mode === "form"} onClick={() => setMode("form")}>
          Add guests one by one
        </button>
        <button type="button" className={mode === "csv" ? "lr-mode is-on" : "lr-mode"} aria-pressed={mode === "csv"} onClick={() => setMode("csv")}>
          Paste CSV rows
        </button>
      </div>

      {mode === "form" ? (
        <div className="lr-rows">
          {drafts.map((d, i) => (
            <fieldset key={d.key} className="lr-row">
              <legend>{`New guest ${i + 1}`}</legend>
              <label className="lr-field">
                Name
                <input type="text" value={d.name} maxLength={60} disabled={busy} onChange={(e) => patch(d.key, { name: e.target.value })} />
              </label>
              <label className="lr-field">
                Household (family)
                <input type="text" value={d.household} maxLength={40} disabled={busy} onChange={(e) => patch(d.key, { household: e.target.value })} />
              </label>
              <label className="lr-field">
                Group
                <select value={d.group} disabled={busy} onChange={(e) => patch(d.key, { group: e.target.value })}>
                  <option value="">No group</option>
                  {groups.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                  <option value={NEW_GROUP}>New group…</option>
                </select>
              </label>
              {d.group === NEW_GROUP && (
                <label className="lr-field">
                  New group name
                  <input type="text" value={d.newGroup} maxLength={40} disabled={busy} onChange={(e) => patch(d.key, { newGroup: e.target.value })} />
                </label>
              )}
              <label className="lr-check">
                <input type="checkbox" checked={d.elder} disabled={busy} onChange={(e) => patch(d.key, { elder: e.target.checked })} />
                Elder
              </label>
              <label className="lr-check">
                <input type="checkbox" checked={d.wheelchair} disabled={busy} onChange={(e) => patch(d.key, { wheelchair: e.target.checked })} />
                Wheelchair user
              </label>
              {drafts.length > 1 && (
                <button type="button" className="lr-small" disabled={busy} onClick={() => setDrafts((ds) => ds.filter((x) => x.key !== d.key))}>
                  Remove row
                </button>
              )}
            </fieldset>
          ))}
          <button type="button" className="lr-small" disabled={busy} onClick={() => setDrafts((ds) => [...ds, blank(nextKey.current++)])}>
            <Icon name="plus" /> Add another guest
          </button>
        </div>
      ) : (
        <label className="lr-field lr-csv">
          CSV rows (name, household, group, tags)
          <textarea
            rows={4}
            value={csv}
            disabled={busy}
            placeholder={"Meera Joshi,Joshi family,Bride family,\nArun Joshi,Joshi family,Bride family,elder"}
            onChange={(e) => setCsv(e.target.value)}
          />
          <span className="muted">Tags can be elder or wheelchair, separated by a semicolon. A header line is optional.</span>
        </label>
      )}

      <div className="lr-leaving">
        <GuestPicker label="Not coming" guests={available} value="" onChange={(id) => setLeaving((l) => (l.includes(id) ? l : [...l, id]))} disabled={busy} />
        {leaving.length > 0 && (
          <ul className="lr-chips" aria-label="Guests not coming">
            {leaving.map((id) => (
              <li key={id} className="lr-chip">
                {nameOf(id)}
                <button type="button" aria-label={`Keep ${nameOf(id)} on the list`} onClick={() => setLeaving((l) => l.filter((x) => x !== id))}>
                  <Icon name="x" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="lr-actions">
        <button type="button" className="primary" disabled={busy || reseating} onClick={() => void onUpdate()}>
          Update guest list
        </button>
        <button type="button" disabled={!canReseat} onClick={() => void onReseat()}>
          Re-seat with fewest moves
        </button>
        {dirty && !reseating && <span className="muted">The guest list changed. Re-seat to place everyone.</span>}
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div className="lr-result" role="status" data-testid="rsvp-result">
          <p>{`Guest list updated: ${result.added} added, ${result.removed} removed.`}</p>
          {result.rules.length > 0 && (
            <>
              <p>Rules removed because they named a guest who is not coming:</p>
              <ul>
                {result.rules.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      {reseating && (
        <p className="lr-status" aria-live="polite">
          <span className="lr-spinner" aria-hidden="true" /> Re-seating with the fewest moves…
        </p>
      )}
      {reseatError && (
        <p className="form-error" role="alert">
          {reseatError}
        </p>
      )}
      {outcome && !reseating && (
        <p className="lr-outcome" role="status" data-testid="reseat-result">
          {`${outcome.movedCount} guests moved, ${outcome.addedCount} added`}
        </p>
      )}
    </section>
  );
}
