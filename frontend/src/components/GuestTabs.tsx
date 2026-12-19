import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { GuestSummary, GuestView } from "../api/types";
import Icon from "./icons";
import { filterGuests } from "./guestFilter";

type TabId = "all" | "households" | "groups" | "elders" | "wheelchair";

interface Bucket {
  name: string;
  members: GuestView[];
}

function bucketBy(guests: GuestView[], key: (g: GuestView) => string | null): Bucket[] {
  const map = new Map<string, Bucket>();
  for (const g of guests) {
    const k = key(g)?.trim();
    if (!k) continue;
    const id = k.toLowerCase();
    const b = map.get(id) ?? { name: k, members: [] };
    b.members.push(g);
    map.set(id, b);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** A household or group matches the search by its own name or by any member's name. */
function filterBuckets(buckets: Bucket[], query: string): Bucket[] {
  const q = query.trim().toLowerCase();
  if (q === "") return buckets;
  return buckets.filter((b) => b.name.toLowerCase().includes(q) || b.members.some((m) => m.name.toLowerCase().includes(q)));
}

function GuestTable({
  guests,
  removal,
}: {
  guests: GuestView[];
  removal?: { selected: Set<string>; toggle: (id: string) => void; toggleAll: (ids: string[], on: boolean) => void; remove: (ids: string[]) => void; busy: boolean };
}) {
  const allOn = removal !== undefined && guests.length > 0 && guests.every((g) => removal.selected.has(g.id));
  return (
    <div className="gi-table-wrap">
      <table>
        <thead>
          <tr>
            {removal && (
              <th>
                <input
                  type="checkbox"
                  aria-label="Select all shown guests"
                  checked={allOn}
                  onChange={(e) => removal.toggleAll(guests.map((g) => g.id), e.target.checked)}
                />
              </th>
            )}
            <th>Name</th>
            <th>Household</th>
            <th>Group</th>
            <th>Tags</th>
            {removal && <th aria-label="Actions" />}
          </tr>
        </thead>
        <tbody>
          {guests.map((g) => (
            <tr key={g.id}>
              {removal && (
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Select ${g.name}`}
                    checked={removal.selected.has(g.id)}
                    onChange={() => removal.toggle(g.id)}
                  />
                </td>
              )}
              <td>{g.name}</td>
              <td>{g.household ?? ""}</td>
              <td>{g.group ?? ""}</td>
              <td>{g.tags.join(", ")}</td>
              {removal && (
                <td>
                  <button type="button" className="gt-remove" disabled={removal.busy} aria-label={`Remove ${g.name}`} onClick={() => removal.remove([g.id])}>
                    <Icon name="trash" /> Remove
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BucketList({ buckets, noun, empty }: { buckets: Bucket[]; noun: "member" | "guest"; empty: string }) {
  if (buckets.length === 0) return <p className="muted">{empty}</p>;
  return (
    <ul className="gt-buckets">
      {buckets.map((b) => (
        <li key={b.name} className="gt-bucket">
          <div className="gt-bucket-head">
            <span className="gt-bucket-name">{b.name}</span>
            <span className="gt-bucket-size">{`${b.members.length} ${noun}${b.members.length === 1 ? "" : "s"}`}</span>
          </div>
          <ul className="gt-members">
            {b.members.map((m) => (
              <li key={m.id} className="gt-member">
                {m.name}
                {m.tags.includes("elder") && <Icon name="elder" label="elder" />}
                {m.tags.includes("wheelchair") && <Icon name="wheelchair" label="wheelchair user" />}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** Step 2 summary as a tablist: All guests, households, groups, elders, wheelchair users. One search covers every tab. */
export default function GuestTabs({
  guests,
  summary,
  onRemove,
  busy = false,
}: {
  guests: GuestView[];
  summary: GuestSummary;
  /** When given, rows get a checkbox and Remove, and "Remove selected" appears. The caller confirms and sends the call. */
  onRemove?: (ids: string[]) => void;
  busy?: boolean;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const uid = useId();
  const [tab, setTab] = useState<TabId>("all");
  const [query, setQuery] = useState("");
  const refs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});

  const households = useMemo(() => bucketBy(guests, (g) => g.household), [guests]);
  const groups = useMemo(() => bucketBy(guests, (g) => g.group), [guests]);
  const tabs: { id: TabId; label: string }[] = [
    { id: "all", label: "All guests" },
    { id: "households", label: `${summary.households} households` },
    { id: "groups", label: `${summary.groups} groups` },
    { id: "elders", label: `${summary.elders} elders` },
    { id: "wheelchair", label: `${summary.wheelchair} wheelchair users` },
  ];

  if (guests.length === 0) return null;

  // Ids that left the list (removed) drop out of the selection.
  const live = new Set(guests.map((g) => g.id));
  const picked = [...selected].filter((id) => live.has(id));
  const removal = onRemove
    ? {
        selected,
        busy,
        toggle: (id: string) =>
          setSelected((cur) => {
            const next = new Set(cur);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
          }),
        toggleAll: (ids: string[], on: boolean) =>
          setSelected((cur) => {
            const next = new Set(cur);
            for (const id of ids) {
              if (on) next.add(id);
              else next.delete(id);
            }
            return next;
          }),
        remove: (ids: string[]) => onRemove(ids),
      }
    : undefined;

  const base =
    tab === "elders"
      ? guests.filter((g) => g.tags.includes("elder"))
      : tab === "wheelchair"
        ? guests.filter((g) => g.tags.includes("wheelchair"))
        : guests;
  const shownGuests = filterGuests(base, query);
  const shownHouseholds = filterBuckets(households, query);
  const shownGroups = filterBuckets(groups, query);
  const count =
    tab === "households"
      ? `${shownHouseholds.length} of ${households.length} households`
      : tab === "groups"
        ? `${shownGroups.length} of ${groups.length} groups`
        : `${shownGuests.length} of ${base.length} guests`;

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const i = tabs.findIndex((t) => t.id === tab);
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    setTab(tabs[next].id);
    refs.current[tabs[next].id]?.focus();
  }

  const panelId = `${uid}-panel`;
  return (
    <div className="gt" data-testid="guest-search">
      <div className="gi-tabs" role="tablist" aria-label="Guest summary">
        {tabs.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            id={`${uid}-tab-${t.id}`}
            className="gi-tab"
            aria-selected={tab === t.id}
            aria-controls={panelId}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            onKeyDown={onKeyDown}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="field-row gt-search">
        <label className="field field-wide">
          <span>Search by name, household or group</span>
          <input type="text" value={query} onChange={(e) => setQuery(e.currentTarget.value)} />
        </label>
        <button type="button" onClick={() => setQuery("")} disabled={query === ""}>
          Clear search
        </button>
      </div>
      <p className="muted" aria-live="polite" data-testid="guest-search-count">
        {count}
      </p>
      {removal && (
        <div className="gt-bulk">
          <button type="button" disabled={busy || picked.length === 0} onClick={() => removal.remove(picked)}>
            <Icon name="trash" /> {`Remove selected (${picked.length})`}
          </button>
        </div>
      )}
      <div role="tabpanel" id={panelId} aria-labelledby={`${uid}-tab-${tab}`} className="gi-list">
        {tab === "households" ? (
          <BucketList buckets={shownHouseholds} noun="member" empty="No household matches." />
        ) : tab === "groups" ? (
          <BucketList buckets={shownGroups} noun="member" empty="No group matches." />
        ) : (
          <GuestTable guests={shownGuests} removal={removal} />
        )}
      </div>
    </div>
  );
}
