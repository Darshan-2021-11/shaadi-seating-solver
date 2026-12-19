import { useMemo, useState } from "react";
import { api, ApiError } from "../api";
import { hasDeleteConstraint } from "../api/client";
import type { ConstraintKind, EventView } from "../api/types";
import "./ConstraintsPanel.css";

export default function ConstraintsPanel({ event, onChanged }: { event: EventView; onChanged: () => void }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [kind, setKind] = useState<ConstraintKind>("APART");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const [removing, setRemoving] = useState<string | null>(null);

  const sorted = useMemo(
    () =>
      [...event.guests].sort((x, y) =>
        x.name < y.name ? -1 : x.name > y.name ? 1 : x.id < y.id ? -1 : x.id > y.id ? 1 : 0,
      ),
    [event.guests],
  );
  const nameById = useMemo(() => new Map(event.guests.map((g) => [g.id, g.name])), [event.guests]);

  if (event.guests.length === 0) {
    return (
      <section className="card" data-testid="constraints-panel">
        <h2>Step 3 · Rules</h2>
        <p className="muted">Import guests first.</p>
      </section>
    );
  }

  const canAdd = a !== "" && b !== "" && a !== b && !sending;

  async function onAdd() {
    if (!canAdd) return;
    setError(null);
    setSending(true);
    try {
      await api.addConstraint(event.eventId, { kind, guestIds: [a, b] });
      setA("");
      setB("");
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not add the rule");
    } finally {
      setSending(false);
    }
  }

  async function onRemove(constraintId: string) {
    if (removing !== null) return;
    setError(null);
    if (!hasDeleteConstraint(api)) {
      setError("Removing rules is not available");
      return;
    }
    setRemoving(constraintId);
    try {
      await api.deleteConstraint(event.eventId, constraintId);
      setRemoved((prev) => new Set(prev).add(constraintId));
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setRemoved((prev) => new Set(prev).add(constraintId));
        setError("Rule already removed");
        onChanged();
      } else {
        setError(err instanceof Error ? err.message : "Could not remove the rule");
      }
    } finally {
      setRemoving(null);
    }
  }

  const options = sorted.map((g) => (
    <option key={g.id} value={g.id}>
      {`${g.name} · ${g.household ?? "no household"}`}
    </option>
  ));

  return (
    <section className="card" data-testid="constraints-panel">
      <h2>Step 3 · Rules</h2>
      <div className="cp-form">
        <label className="cp-field">
          <span>Guest A</span>
          <select value={a} onChange={(e) => setA(e.currentTarget.value)} disabled={sending}>
            <option value="">Choose a guest</option>
            {options}
          </select>
        </label>
        <label className="cp-field">
          <span>Guest B</span>
          <select value={b} onChange={(e) => setB(e.currentTarget.value)} disabled={sending}>
            <option value="">Choose a guest</option>
            {options}
          </select>
        </label>
        <fieldset className="cp-kind">
          <legend>Rule</legend>
          <label>
            <input
              type="radio"
              name="cp-kind"
              value="APART"
              checked={kind === "APART"}
              onChange={() => setKind("APART")}
            />
            Keep apart
          </label>
          <label>
            <input
              type="radio"
              name="cp-kind"
              value="TOGETHER"
              checked={kind === "TOGETHER"}
              onChange={() => setKind("TOGETHER")}
            />
            Keep together
          </label>
        </fieldset>
        <button type="button" className="primary" disabled={!canAdd} onClick={onAdd}>
          Add rule
        </button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <ul className="cp-rules" aria-label="Rules">
        {event.constraints
          .filter((c) => !removed.has(c.id))
          .map((c) => {
            const [x, y] = c.guestIds;
            const nx = nameById.get(x) ?? x;
            const ny = nameById.get(y) ?? y;
            return (
              <li key={c.id} className={c.kind === "APART" ? "cp-apart" : "cp-together"}>
                <span className="cp-rule-text">
                  {c.kind === "APART" ? `🚫 Keep apart: ${nx} ↔ ${ny}` : `🤝 Keep together: ${nx} ↔ ${ny}`}
                </span>
                <button
                  type="button"
                  className="cp-remove"
                  aria-label={`Remove rule ${c.kind} ${nx} and ${ny}`}
                  disabled={removing !== null}
                  onClick={() => onRemove(c.id)}
                >
                  Remove
                </button>
              </li>
            );
          })}
      </ul>
    </section>
  );
}
