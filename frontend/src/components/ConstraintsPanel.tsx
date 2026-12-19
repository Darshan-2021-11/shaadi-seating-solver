import type { EventView } from "../api/types";

// Stub: a T04 task builds this panel. Props are fixed by ARCHITECTURE.md §6.1.
export default function ConstraintsPanel(props: { event: EventView; onChanged: () => void }) {
  void props;
  return (
    <section className="card" data-testid="constraints-panel">
      <h2>Step 3 · Rules</h2>
      <p className="muted">Not built yet</p>
    </section>
  );
}
