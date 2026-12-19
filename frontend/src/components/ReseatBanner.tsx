import Icon from "./icons";
import "./ReseatBanner.css";

/** Sticky notice shown when the guest list or rules changed after the latest plan was made. */
export default function ReseatBanner({
  reseating,
  error,
  canAct,
  onKeepSeats,
  onFullSolve,
  onDismiss,
}: {
  reseating: "keep" | "full" | null;
  error: string | null;
  canAct: boolean;
  onKeepSeats: () => void;
  onFullSolve: () => void;
  onDismiss: () => void;
}) {
  const busy = reseating !== null || !canAct;
  return (
    <div className="rb" role="status" data-testid="reseat-banner">
      <Icon name="pin" className="rb-icon" />
      <div className="rb-body">
        <p className="rb-text">Guest list, rules or hall changed since this plan. Re-seat to update.</p>
        <div className="rb-actions">
          <button type="button" className="primary rb-btn" disabled={busy} onClick={() => onKeepSeats()}>
            Re-seat with fewest moves
          </button>
          <button type="button" className="rb-btn rb-full" disabled={busy} onClick={() => onFullSolve()}>
            Full re-solve
          </button>
          {reseating !== null && (
            <span className="rb-working" aria-live="polite">
              {reseating === "keep" ? "Re-seating with the fewest moves…" : "Solving from scratch…"}
            </span>
          )}
        </div>
        {error && (
          <p className="form-error rb-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <button type="button" className="rb-close" aria-label="Dismiss" onClick={onDismiss}>
        <Icon name="x" />
      </button>
    </div>
  );
}
