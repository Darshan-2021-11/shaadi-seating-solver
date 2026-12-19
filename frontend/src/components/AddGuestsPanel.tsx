import { useEffect, useMemo, useRef, useState } from "react";
import type { EventView, GuestRow, Tag } from "../api/types";
import { parseRsvpCsv, toRow } from "../lib/rsvpRows";
import Combobox from "./Combobox";
import Icon from "./icons";
import type { SelectOption } from "./Select";
import "./AddGuestsPanel.css";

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

export default function AddGuestsPanel({
  event,
  apply,
}: {
  event: EventView;
  /** Sends the rows through the rsvp route (the section shows the result and refreshes the event). */
  apply: (add: GuestRow[]) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"form" | "csv">("form");
  const [drafts, setDrafts] = useState<Draft[]>([blank(1)]);
  const nextKey = useRef(2);
  const [csv, setCsv] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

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

  async function onAdd() {
    setError(null);
    let rows: GuestRow[];
    try {
      rows = collectRows();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read those rows");
      return;
    }
    if (rows.length === 0) {
      setError("Add at least one guest name.");
      return;
    }
    setBusy(true);
    try {
      await apply(rows);
      if (!alive.current) return;
      setDrafts([blank(nextKey.current++)]);
      setCsv("");
    } catch (err) {
      if (alive.current) setError(err instanceof Error ? err.message : "Could not update the guest list");
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  if (!open) {
    return (
      <div className="lr-closed">
        <button type="button" aria-expanded="false" onClick={() => setOpen(true)}>
          <Icon name="plus" /> Add guests
        </button>
      </div>
    );
  }

  return (
    <div className="lr" data-testid="add-guests" role="group" aria-label="Add guests">
      <p className="muted lr-intro">
        Add new guests, one by one or from CSV rows. Everyone else keeps their seat where possible.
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

      <div className="lr-actions">
        <button type="button" className="primary" disabled={busy} onClick={() => void onAdd()}>
          Add to guest list
        </button>
        <button type="button" disabled={busy} onClick={() => setOpen(false)}>
          Close
        </button>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
