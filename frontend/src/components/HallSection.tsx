import { useState } from "react";
import { api, ApiError } from "../api";
import type { EventView } from "../api/types";
import { fromTables, hallErrors, hallWarnings, sameHall, toInputs, type EditTable } from "../lib/hallEdit";
import { getToken } from "../lib/storage";
import HallEditor from "./HallEditor";

function sig(event: EventView): string {
  return JSON.stringify(event.tables);
}

/** Hall section (F9): the editor on the saved tables, with Save (PUT tables) and Discard. */
export default function HallSection({ event, onSaved }: { event: EventView; onSaved: (e: EventView) => void }) {
  const [draft, setDraft] = useState<EditTable[]>(() => fromTables(event.tables));
  const [seen, setSeen] = useState(() => sig(event));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The saved hall changed (after Save or a reload): start the draft again from it.
  if (seen !== sig(event)) {
    setSeen(sig(event));
    setDraft(fromTables(event.tables));
  }

  const saved = fromTables(event.tables);
  const dirty = !sameHall(draft, saved);
  const errors = hallErrors(draft);
  const wheelchair = event.guests.filter((g) => g.tags.includes("wheelchair")).length;
  const warnings = hallWarnings(draft, event.guests.length, wheelchair);
  const canSave = dirty && errors.length === 0 && warnings.length === 0 && !saving && typeof api.updateTables === "function";

  async function save() {
    if (!api.updateTables) return;
    setSaving(true);
    setError(null);
    try {
      const next = await api.updateTables(event.eventId, getToken(event.eventId) ?? "", toInputs(draft));
      setSeen(sig(next));
      setDraft(fromTables(next.tables));
      onSaved(next);
    } catch (err) {
      const network = err instanceof ApiError && err.status === 0;
      const why = network
        ? "Couldn't reach the server"
        : err instanceof Error && err.message
          ? err.message
          : "Something went wrong";
      setError(`Couldn't save the hall: ${why}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card" data-testid="hall-section" aria-labelledby="hall-heading">
      <h2 id="hall-heading">Hall</h2>
      <p className="muted">Set each table&apos;s seats, warmth and wheelchair access. Changes apply when you save.</p>
      <HallEditor tables={draft} onChange={setDraft} disabled={saving} warnings={warnings} />
      {errors.map((e) => (
        <p key={e} className="form-error">
          {e}
        </p>
      ))}
      {error && (
        <p className="form-error" role="alert" data-testid="hall-error">
          {error}{" "}
          <button type="button" disabled={!canSave} onClick={() => void save()}>
            Retry
          </button>
        </p>
      )}
      <div className="actions">
        <button type="button" className="primary" disabled={!canSave} onClick={() => void save()}>
          Save hall
        </button>{" "}
        <button
          type="button"
          disabled={!dirty || saving}
          onClick={() => {
            setDraft(fromTables(event.tables));
            setError(null);
          }}
        >
          Discard
        </button>
      </div>
    </section>
  );
}
