import type { ChaosCap } from "../api/types";
import { CHAOS_CAPS, capLabel } from "../lib/useReseat";
import Icon from "./icons";
import "./ReseatBanner.css";

/**
 * Notice shown when the hall, guests or rules changed after the latest plan was made.
 * "toast" is a fixed popup near the top of the page (stays until dismissed or re-seated);
 * "inline" is the quieter banner on the Plan section.
 */
export default function ReseatBanner({
  variant,
  showActions = true,
  reseating,
  error,
  canAct,
  onKeepSeats,
  onFullSolve,
  onDismiss,
  cap,
  onCapChange,
  onPreview,
}: {
  variant: "toast" | "inline";
  showActions?: boolean;
  reseating: "keep" | "full" | "preview" | null;
  error: string | null;
  canAct: boolean;
  onKeepSeats: () => void;
  onFullSolve: () => void;
  onDismiss: () => void;
  /** Chaos Cap picker. Shown only when onPreview is given (the API supports CP-SAT re-seat). */
  cap?: ChaosCap;
  onCapChange?: (cap: ChaosCap) => void;
  onPreview?: () => void;
}) {
  const busy = reseating !== null || !canAct;
  const toast = variant === "toast";
  return (
    <div
      className={toast ? "rb rb-toast" : "rb rb-inline"}
      role={toast ? "alert" : "status"}
      data-testid={toast ? "reseat-banner" : "reseat-inline"}
    >
      <Icon name="pin" className="rb-icon" />
      <div className="rb-body">
        <p className="rb-text">
          {toast
            ? "Your hall, guests or rules changed after this seating was made. Recalculate to update it."
            : "This seating is out of date. Recalculate to update it."}
        </p>
        {(toast || showActions) && (
          <div className="rb-actions">
            <button type="button" className="primary rb-btn" disabled={busy} onClick={() => onKeepSeats()}>
              Recalculate (keep most seats)
            </button>
            <button type="button" className="rb-btn rb-full" disabled={busy} onClick={() => onFullSolve()}>
              Start fresh
            </button>
            {reseating !== null && (
              <span className="rb-working" aria-live="polite">
                {reseating === "keep"
                  ? "Recalculating, keeping most seats…"
                  : reseating === "preview"
                    ? "Working out the fewest moves…"
                    : "Solving from scratch…"}
              </span>
            )}
          </div>
        )}
        {(toast || showActions) && onPreview && (
          <div className="rb-cap" data-testid="chaos-cap">
            <label className="rb-cap-label">
              <span>Most people allowed to change tables</span>
              <select
                value={cap === null || cap === undefined ? "any" : String(cap)}
                disabled={busy}
                onChange={(e) => onCapChange?.(e.target.value === "any" ? null : (Number(e.target.value) as ChaosCap))}
              >
                {CHAOS_CAPS.map((c) => (
                  <option key={capLabel(c)} value={c === null ? "any" : String(c)}>
                    {capLabel(c)}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="rb-btn" disabled={busy} onClick={() => onPreview()}>
              Preview re-seat
            </button>
          </div>
        )}
        {error && (
          <p className="form-error rb-error" role="alert">
            {error}
          </p>
        )}
      </div>
      {toast && (
        <button type="button" className="rb-close" aria-label="Dismiss" onClick={onDismiss}>
          <Icon name="x" />
        </button>
      )}
    </div>
  );
}
