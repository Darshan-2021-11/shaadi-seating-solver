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
}: {
  variant: "toast" | "inline";
  showActions?: boolean;
  reseating: "keep" | "full" | null;
  error: string | null;
  canAct: boolean;
  onKeepSeats: () => void;
  onFullSolve: () => void;
  onDismiss: () => void;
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
                {reseating === "keep" ? "Recalculating, keeping most seats…" : "Solving from scratch…"}
              </span>
            )}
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
