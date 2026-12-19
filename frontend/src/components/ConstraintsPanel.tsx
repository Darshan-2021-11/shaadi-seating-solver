import { useMemo, useState } from "react";
import { api, ApiError } from "../api";
import { hasDeleteConstraint } from "../api/client";
import Icon from "./icons";
import type { ConstraintKind, EventView } from "../api/types";
import { getToken } from "../lib/storage";
import GuestPicker from "./GuestPicker";
import Select from "./Select";
import RulesInWords from "./RulesInWords";
import "./ConstraintsPanel.css";

const KIND_HELP: Record<ConstraintKind, string> = {
  APART: "These two guests will never share a table.",
  TOGETHER: "These two guests will always share a table.",
  PIN: "This guest, and their household, will sit at the table you choose.",
};

const KIND_BADGE: Record<ConstraintKind, string> = { APART: "Apart", TOGETHER: "Together", PIN: "Pin" };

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
      <div className="cp-builder">
        <div className="cp-builder-head">
          <h3 className="cp-builder-title">Add a rule</h3>
          <fieldset className="cp-seg">
            <legend>Rule</legend>
            <label className="cp-seg-opt">
              <input type="radio" name="cp-kind" value="APART" checked={kind === "APART"} onChange={() => setKind("APART")} />
              <Icon name="apart" />
              Keep apart
            </label>
            <label className="cp-seg-opt">
              <input
                type="radio"
                name="cp-kind"
                value="TOGETHER"
                checked={kind === "TOGETHER"}
                onChange={() => setKind("TOGETHER")}
              />
              <Icon name="link" />
              Keep together
            </label>
            {canPin && (
              <label className="cp-seg-opt">
                <input type="radio" name="cp-kind" value="PIN" checked={kind === "PIN"} onChange={() => setKind("PIN")} />
                <Icon name="pin" />
                Pin to table
              </label>
            )}
          </fieldset>
        </div>
        <p className="cp-help muted">{KIND_HELP[kind]}</p>
        <div className="cp-fields">
          <GuestPicker label={isPin ? "Guest" : "Guest A"} guests={sorted} value={a} onChange={setA} disabled={sending} />
          {isPin ? (
            <Select
              label="Table"
              value={tableId}
              onChange={setTableId}
              disabled={sending}
              placeholder="Choose a table"
              options={event.tables.map((t) => ({
                value: t.id,
                label: t.label,
                hint: `${t.capacity} seats${t.warmth === "warm" ? " · warm" : t.warmth === "draughty" ? " · draughty" : ""}${t.accessible ? " · wheelchair space" : ""}`,
              }))}
            />
          ) : (
            <GuestPicker label="Guest B" guests={sorted} value={b} onChange={setB} disabled={sending} />
          )}
          <button type="button" className="primary cp-add" disabled={!canAdd} onClick={onAdd}>
            <Icon name="plus" /> {isPin ? "Pin guest" : "Add rule"}
          </button>
        </div>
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
              <li key={c.id} className={`cp-rule ${cls}`}>
                <span className="cp-badge">
                  <Icon name={c.kind === "PIN" ? "pin" : c.kind === "APART" ? "apart" : "link"} /> {KIND_BADGE[c.kind]}
                </span>
                <span className="cp-rule-text">{text}</span>
                <button
                  type="button"
                  className="cp-remove"
                  aria-label={c.kind === "PIN" ? `Remove pin ${nx}` : `Remove rule ${c.kind} ${nx} and ${ny}`}
                  disabled={removing !== null}
                  onClick={() => onRemove(c.id)}
                >
                  <Icon name="x" /> Remove
                </button>
              </li>
            );
          })}
      </ul>
    </section>
  );
}
