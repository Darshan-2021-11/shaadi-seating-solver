import { useState, type ChangeEvent } from "react";
import { api, ApiError } from "../api";
import type { EventView } from "../api/types";
import "./GuestImportPanel.css";

const MAX_BYTES = 200_000;

function readFileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file"));
    reader.readAsText(file);
  });
}

export default function GuestImportPanel({ event, onChanged }: { event: EventView; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setError(null);
    if (file.size > MAX_BYTES) {
      setError(`This file is too large. The limit is ${MAX_BYTES.toLocaleString("en-IN")} bytes.`);
      input.value = "";
      return;
    }
    setBusy(true);
    try {
      const text = await readFileText(file);
      await api.importGuests(event.eventId, text);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : "Import failed");
    } finally {
      setBusy(false);
      input.value = "";
    }
  }

  const s = event.guestSummary;
  return (
    <section className="card" data-testid="guest-import-panel">
      <h2>Step 2 · Guests</h2>
      {s === null ? (
        <>
          <p className="muted">
            Upload a CSV with columns name, household, group, tags (tags: elder; wheelchair). People in the same
            household always sit together.
          </p>
          <div className="gi-actions">
            <label className="gi-upload">
              <span>Upload guest CSV</span>
              <input type="file" accept=".csv,text/csv" disabled={busy} onChange={onFile} />
            </label>
            <a href="/sample-guests.csv" download>
              Download sample CSV
            </a>
          </div>
          {busy && <p className="muted" aria-live="polite">Importing…</p>}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </>
      ) : (
        <>
          <ul className="gi-chips" aria-label="Guest summary">
            <li className="gi-chip">{s.guests} guests</li>
            <li className="gi-chip">{s.households} households</li>
            <li className="gi-chip">{s.groups} groups</li>
            <li className="gi-chip">{s.elders} elders</li>
            <li className="gi-chip">{s.wheelchair} wheelchair users</li>
          </ul>
          <details className="gi-list">
            <summary>See guest list</summary>
            <div className="gi-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Household</th>
                    <th>Group</th>
                    <th>Tags</th>
                  </tr>
                </thead>
                <tbody>
                  {event.guests.map((g) => (
                    <tr key={g.id}>
                      <td>{g.name}</td>
                      <td>{g.household ?? ""}</td>
                      <td>{g.group ?? ""}</td>
                      <td>{g.tags.join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  );
}
