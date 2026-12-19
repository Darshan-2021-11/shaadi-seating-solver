import { useMemo, useState } from "react";
import { api, ApiError } from "../api";
import { hasDeleteConstraint } from "../api/client";
import Icon from "./icons";
import type { ConstraintKind, EventView } from "../api/types";
import { getToken } from "../lib/storage";
import GuestPicker from "./GuestPicker";
import RulesInWords from "./RulesInWords";
import "./ConstraintsPanel.css";

export default function ConstraintsPanel({ event, onChanged }: { event: EventView; onChanged: () => void }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [tableId, setTableId] = useState("");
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

  const isPin = kind === "PIN";
  const canPin = typeof api.pinGuest === "function";
  const canAdd = isPin ? a !== "" && tableId !== "" && !sending : a !== "" && b !== "" && a !== b && !sending;

  async function onAdd() {
    if (!canAdd) return;
    setError(null);
    setSending(true);
    try {
      if (kind === "PIN") {
        if (!api.pinGuest) throw new Error("Pinning guests is not available");
        await api.pinGuest(event.eventId, getToken(event.eventId) ?? "", a, tableId);
        setTableId("");
      } else {
        await api.addConstraint(event.eventId, { kind, guestIds: [a, b] });
        setB("");
      }
      setA("");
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

  return (
    <section className="card" data-testid="constraints-panel">
      <h2>Step 3 · Rules</h2>
      <RulesInWords event={event} onChanged={onChanged} />
      <div className="cp-form">
        <GuestPicker label={isPin ? "Guest" : "Guest A"} guests={sorted} value={a} onChange={setA} disabled={sending} />
        {isPin ? (
          <label className="cp-field cp-table">
            Table
            <select value={tableId} onChange={(e) => setTableId(e.target.value)} disabled={sending}>
              <option value="">Choose a table</option>
              {event.tables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <GuestPicker label="Guest B" guests={sorted} value={b} onChange={setB} disabled={sending} />
        )}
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
          {canPin && (
            <label>
              <input
                type="radio"
                name="cp-kind"
                value="PIN"
                checked={kind === "PIN"}
                onChange={() => setKind("PIN")}
              />
              Pin to table
            </label>
          )}
        </fieldset>
        <button type="button" className="primary" disabled={!canAdd} onClick={onAdd}>
          {isPin ? "Pin guest" : "Add rule"}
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
            const ny = y === undefined ? "" : (nameById.get(y) ?? y);
            const label = event.tables.find((t) => t.id === c.tableId)?.label ?? c.tableId ?? "?";
            const text =
              c.kind === "PIN"
                ? `Pinned: ${nx} → ${label}`
                : c.kind === "APART"
                  ? `Keep apart: ${nx} ↔ ${ny}`
                  : `Keep together: ${nx} ↔ ${ny}`;
            const cls = c.kind === "PIN" ? "cp-pin" : c.kind === "APART" ? "cp-apart" : "cp-together";
            return (
              <li key={c.id} className={cls}>
                <span className="cp-rule-text">
                  <Icon name={c.kind === "PIN" ? "pin" : c.kind === "APART" ? "apart" : "link"} /> {text}
                </span>
                <button
                  type="button"
                  className="cp-remove"
                  aria-label={c.kind === "PIN" ? `Remove pin ${nx}` : `Remove rule ${c.kind} ${nx} and ${ny}`}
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
