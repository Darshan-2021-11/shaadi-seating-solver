import { useState, type ChangeEvent, type ReactNode } from "react";
import { api, ApiError } from "../api";
import type { EventView } from "../api/types";
import GuestTabs from "./GuestTabs";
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

export default function GuestImportPanel({
  event,
  onChanged,
  onRemove,
  removing = false,
  children,
}: {
  event: EventView;
  onChanged: () => void;
  /** Per-row and "Remove selected" removal in the guest table. */
  onRemove?: (ids: string[]) => void;
  removing?: boolean;
  /** Shown after the guest tabs once guests are imported (the Add guests form and results). */
  children?: ReactNode;
}) {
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
      <h2>Guests</h2>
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
          {children && <div className="gi-toolbar" data-testid="guests-toolbar">{children}</div>}
          <GuestTabs guests={event.guests} summary={s} onRemove={onRemove} busy={removing} />
        </>
      )}
    </section>
  );
}
