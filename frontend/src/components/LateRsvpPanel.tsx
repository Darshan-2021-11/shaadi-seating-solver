import { useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError } from "../api";
import type { EventView, GuestRow, SolveView, Tag } from "../api/types";
import { parseRsvpCsv, toRow } from "../lib/rsvpRows";
import { useReseat, type ReseatOutcome } from "../lib/useReseat";
import { getToken } from "../lib/storage";
import Combobox from "./Combobox";
import GuestPicker from "./GuestPicker";
import Icon from "./icons";
import type { SelectOption } from "./Select";
import "./LateRsvpPanel.css";

export type { ReseatOutcome };

interface Draft {
  key: number;
  name: string;
  household: string;
  group: string;
  elder: boolean;
  wheelchair: boolean;
}

function blank(key: number): Draft {
  return { key, name: "", household: "", group: "", elder: false, wheelchair: false };
}

function describe(c: EventView["constraints"][number], nameOf: (id: string) => string, tableLabel: (id: string) => string): string {
  const [x, y] = c.guestIds;
  if (c.kind === "PIN") return `Pinned: ${nameOf(x)} → ${tableLabel(c.tableId ?? "")}`;
  const word = c.kind === "APART" ? "Keep apart" : "Keep together";
  return `${word}: ${nameOf(x)} ↔ ${nameOf(y ?? "")}`;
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
  const [dirtyFor, setDirtyFor] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const reseat = useReseat(event, solve, onSolveChange, onReseated);
  const reseating = reseat.reseating !== null;
  const dirty = dirtyFor !== null && solve?.runId === dirtyFor;

  const households = useMemo(() => {
    const map = new Map<string, { name: string; members: number; groups: Map<string, number> }>();
    for (const g of event.guests) {
      const name = g.household?.trim();
      if (!name) continue;
      const e = map.get(name.toLowerCase()) ?? { name, members: 0, groups: new Map<string, number>() };
      e.members += 1;
      if (g.group) e.groups.set(g.group, (e.groups.get(g.group) ?? 0) + 1);
      map.set(name.toLowerCase(), e);
    }
    return [...map.values()]
      .sort((x, y) => x.name.localeCompare(y.name))
      .map((e) => {
        const top = [...e.groups.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
        const opt: SelectOption & { group: string | null } = {
          value: e.name,
          label: e.name,
          hint: `${e.members} ${e.members === 1 ? "member" : "members"}${top ? ` · ${top}` : ""}`,
          group: top,
        };
        return opt;
      });
  }, [event.guests]);
  const groups = useMemo<SelectOption[]>(() => {
    const counts = new Map<string, number>();
    for (const g of event.guests) if (g.group) counts.set(g.group, (counts.get(g.group) ?? 0) + 1);
    return [...counts.entries()]
      .sort((x, y) => x[0].localeCompare(y[0]))
      .map(([name, n]) => ({ value: name, label: name, hint: `${n} ${n === 1 ? "guest" : "guests"}` }));
  }, [event.guests]);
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
        return toRow(d.name, d.household, d.group, tags);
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
      setDirtyFor(solve?.runId ?? null);
      reseat.clearOutcome();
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

  const canReseat = solve.status === "DONE" && !reseating && !busy;
  const outcome = reseat.outcome;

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
              <Combobox
                label="Household (family)"
                noun="household"
                value={d.household}
                options={households}
                maxLength={40}
                disabled={busy}
                placeholder="Pick or type a family"
                onChange={(text, picked) => {
                  const g = (picked as (SelectOption & { group?: string | null }) | null)?.group;
                  patch(d.key, g ? { household: text, group: g } : { household: text });
                }}
              />
              <Combobox
                label="Group"
                noun="group"
                value={d.group}
                options={groups}
                maxLength={40}
                disabled={busy}
                placeholder="Pick or type a group"
                onChange={(text) => patch(d.key, { group: text })}
              />
              <div className="lr-toggles" role="group" aria-label="Tags">
                <label className={d.elder ? "lr-toggle is-on" : "lr-toggle"}>
                  <input type="checkbox" checked={d.elder} disabled={busy} onChange={(e) => patch(d.key, { elder: e.target.checked })} />
                  <Icon name="elder" />
                  Elder
                </label>
                <label className={d.wheelchair ? "lr-toggle is-on" : "lr-toggle"}>
                  <input
                    type="checkbox"
                    checked={d.wheelchair}
                    disabled={busy}
                    onChange={(e) => patch(d.key, { wheelchair: e.target.checked })}
                  />
                  <Icon name="wheelchair" />
                  Wheelchair user
                </label>
              </div>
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
        <button type="button" disabled={!canReseat} onClick={() => void reseat.keepSeats()}>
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
      {reseat.error && (
        <p className="form-error" role="alert">
          {reseat.error}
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
