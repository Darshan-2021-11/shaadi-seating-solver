import type { EventView, SolveView } from "../api/types";

// Stub: a T04 task builds this panel. Props are fixed by ARCHITECTURE.md §6.1.
export default function SeatingChart({ solve }: { event: EventView; solve: SolveView | null }) {
  if (solve?.status !== "DONE") return null;
  return (
    <section className="card" data-testid="seating-chart">
      <h2>Seating chart</h2>
      <p className="muted">Not built yet</p>
    </section>
  );
}
