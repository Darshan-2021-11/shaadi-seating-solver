import type { EventView, SolveView } from "../api/types";

// Stub: a T04 task builds this panel. Props are fixed by ARCHITECTURE.md §6.1.
export default function SolvePanel(props: {
  event: EventView;
  solve: SolveView | null;
  onSolveChange: (s: SolveView) => void;
}) {
  void props;
  return (
    <section className="card" data-testid="solve-panel">
      <h2>Step 4 · Seat them</h2>
      <p className="muted">Not built yet</p>
    </section>
  );
}
