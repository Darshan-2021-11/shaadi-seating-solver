import { useState } from "react";
import { api, ApiError } from "../api";
import type { EventView, GuestRow } from "../api/types";
import { getToken } from "../lib/storage";
import AddGuestsPanel from "./AddGuestsPanel";
import GuestImportPanel from "./GuestImportPanel";

function describe(
  c: EventView["constraints"][number],
  nameOf: (id: string) => string,
  tableLabel: (id: string) => string,
): string {
  const [x, y] = c.guestIds;
  if (c.kind === "PIN") return `Pinned: ${nameOf(x)} → ${tableLabel(c.tableId ?? "")}`;
  const word = c.kind === "APART" ? "Keep apart" : "Keep together";
  return `${word}: ${nameOf(x)} ↔ ${nameOf(y ?? "")}`;
}

/** Guests section (F9): import until imported, then the tabs with search and removal, and the Add guests form.
 * Adds and removals both go through the rsvp route; the page then marks the plan out of date. */
export default function GuestsSection({ event, onChanged }: { event: EventView; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ added: number; removed: number; rules: string[] } | null>(null);

  const nameOf = (id: string) => event.guests.find((g) => g.id === id)?.name ?? id;
  const tableLabel = (id: string) => event.tables.find((t) => t.id === id)?.label ?? id;

  async function apply(add: GuestRow[], remove: string[]) {
    if (!api.rsvp) throw new Error("Updating the guest list is not available");
    const res = await api.rsvp(event.eventId, getToken(event.eventId) ?? "", { add, remove });
    const rules = res.removedConstraints.map((id) => {
      const c = event.constraints.find((x) => x.id === id);
      return c ? describe(c, nameOf, tableLabel) : id;
    });
    setResult({ added: res.added.length, removed: res.removed.length, rules });
    onChanged();
  }

  async function onRemove(ids: string[]) {
    if (ids.length === 0) return;
    const who = ids.length === 1 ? nameOf(ids[0]) : `${ids.length} guests`;
    if (!window.confirm(`Remove ${who} from the guest list? Rules that name them are removed too.`)) return;
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      await apply([], ids);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Could not remove the guests");
    } finally {
      setBusy(false);
    }
  }

  return (
    <GuestImportPanel event={event} onChanged={onChanged} onRemove={api.rsvp ? (ids) => void onRemove(ids) : undefined} removing={busy}>
      {api.rsvp && (
        <AddGuestsPanel
          event={event}
          apply={async (rows) => {
            setError(null);
            setResult(null);
            await apply(rows, []);
          }}
        />
      )}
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
    </GuestImportPanel>
  );
}
