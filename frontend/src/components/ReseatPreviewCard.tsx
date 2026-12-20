import type { SolveView } from "../api/types";
import type { ReseatPreview } from "../lib/useReseat";
import Icon from "./icons";
import "./ReseatBanner.css";

function people(n: number): string {
  return `${n} ${n === 1 ? "person" : "people"}`;
}

/** Result of a Chaos Cap re-seat: a preview to accept or discard, or the reason no plan fits. */
export default function ReseatPreviewCard({
  preview,
  current,
  onAccept,
  onDiscard,
}: {
  preview: ReseatPreview;
  current: SolveView | null;
  onAccept: () => void;
  onDiscard: () => void;
}) {
  const { response, moved, added } = preview;
  const plan = response.solve;
  if (!plan?.result) {
    return (
      <div className="rb rb-inline rb-preview" role="alert" data-testid="reseat-infeasible">
        <Icon name="pin" className="rb-icon" />
        <div className="rb-body">
          <p className="rb-text">{response.message}</p>
          {response.status === "INFEASIBLE" && <p className="rb-sub">Checked exactly: this is a proof, not a guess.</p>}
          <div className="rb-actions">
            <button type="button" className="rb-btn rb-full" onClick={onDiscard}>
              Dismiss
            </button>
          </div>
        </div>
      </div>
    );
  }
  const movedCount = response.moved ?? moved.size;
  const addedCount = response.added ?? added.size;
  const before = current?.result?.score;
  return (
    <div className="rb rb-inline rb-preview" role="status" data-testid="reseat-preview">
      <Icon name="check" className="rb-icon" />
      <div className="rb-body">
        <p className="rb-text">
          {movedCount === 0 ? "No one has to change tables" : `${people(movedCount)} would change tables`}, {addedCount} added
        </p>
        <p className="rb-sub">
          Score {plan.result.score}
          {before !== undefined && ` (now ${before})`}. No rules broken.
          {response.bestFoundWithinTimeLimit && " Best plan found within the time limit, not proven the fewest moves."}{" "}
          The chart below shows the preview. Nothing is saved until you accept.
        </p>
        <div className="rb-actions">
          <button type="button" className="primary rb-btn" onClick={onAccept}>
            Accept this plan
          </button>
          <button type="button" className="rb-btn rb-full" onClick={onDiscard}>
            Discard
          </button>
        </div>
      </div>
    </div>
  );
}
