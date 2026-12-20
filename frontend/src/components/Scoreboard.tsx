import type { EventView, SolveView } from "../api/types";
import { useDemoMode } from "../lib/demoMode";
import { isManual } from "../lib/plan";
import "./Scoreboard.css";

export default function Scoreboard({ solve, editing = false }: { event: EventView; solve: SolveView | null; editing?: boolean }) {
  const demo = useDemoMode();
  if (solve?.status !== "DONE" || !solve.result) return null;
  const { hardViolations, metrics: m, candidates, bestSeed, solver, hardRulesImpossible, fallbackTimedOut, message } = solve.result;
  const manual = editing || isManual(solve);
  const solverText =
    solver === "cpsat"
      ? "CP-SAT (OR-Tools) re-seat: fewest moves first, then best score"
      : solver === "cpsat-fallback"
        ? "CP-SAT fallback: annealing broke a rule, CP-SAT found a plan that breaks none"
        : hardRulesImpossible
          ? "Annealing plan kept: CP-SAT proved no plan can keep every rule"
          : fallbackTimedOut
            ? "Annealing plan kept: the CP-SAT fallback did not finish"
            : null;

  return (
    <section className="card scoreboard" data-testid="scoreboard" aria-labelledby="scoreboard-heading">
      <h2 id="scoreboard-heading">Scoreboard</h2>
      {hardRulesImpossible && !editing && (
        <p className="sb-impossible" role="status" data-testid="rules-impossible">
          {message ?? "No seating can satisfy every rule with this hall; the plan below breaks as few as possible."}
        </p>
      )}
      <div className="sb-tiles">
        <div className={hardViolations === 0 ? "sb-tile sb-ok" : "sb-tile sb-bad"} data-testid="tile-broken">
          <span className="sb-label">Rules broken</span>
          <span className="sb-value">{hardViolations}</span>
        </div>
        <div className="sb-tile" data-testid="tile-elders">
          <span className="sb-label">Elders at warm tables</span>
          <span className="sb-value">{`${m.eldersAtWarm}/${m.eldersTotal}`}</span>
        </div>
        <div className="sb-tile" data-testid="tile-group">
          <span className="sb-label">Guests sitting with their group</span>
          <span className="sb-value">{`${m.withGroupmatePct}%`}</span>
        </div>
        <div className="sb-tile" data-testid="tile-rules">
          <span className="sb-label">Your rules kept</span>
          <span className="sb-value">
            {`${m.apartSatisfied + m.togetherSatisfied}/${m.apartTotal + m.togetherTotal}`}
          </span>
        </div>
        {m.pinsKept !== undefined && (
          <div className="sb-tile" data-testid="tile-pins">
            <span className="sb-label">Pinned guests in place</span>
            <span className="sb-value">{m.pinsKept}</span>
          </div>
        )}
        {manual ? (
          <div className="sb-tile sb-runs" data-testid="tile-runs">
            <span className="sb-label">{demo ? "Manual edit" : "Your edited seating"}</span>
            <span className="sb-edit-note">{editing ? "Unsaved changes" : "Saved by hand, not from the solver"}</span>
          </div>
        ) : demo && candidates.length > 0 ? (
          <div className="sb-tile sb-runs" data-testid="tile-runs">
            <span className="sb-label">Solver runs</span>
            <ul>
              {candidates.map((c) => (
                <li key={c.seed} className={c.seed === bestSeed ? "sb-best" : undefined}>
                  {`seed ${c.seed}: ${c.score}`}
                  {c.hardViolations > 0 && ` · ${c.hardViolations} broken`}
                  {c.seed === bestSeed && " (best)"}
                </li>
              ))}
            </ul>
            <span className="sb-caption">Best of 4 parallel runs on AWS Step Functions + Lambda</span>
          </div>
        ) : null}
        {demo && !editing && solverText && (
          <div className="sb-tile sb-runs" data-testid="tile-solver">
            <span className="sb-label">Solver</span>
            <span className="sb-edit-note">{solverText}</span>
          </div>
        )}
      </div>
    </section>
  );
}
