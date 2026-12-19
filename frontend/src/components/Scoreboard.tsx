import type { EventView, SolveView } from "../api/types";
import { useDemoMode } from "../lib/demoMode";
import "./Scoreboard.css";

export default function Scoreboard({ solve, editing = false }: { event: EventView; solve: SolveView | null; editing?: boolean }) {
  const demo = useDemoMode();
  if (solve?.status !== "DONE" || !solve.result) return null;
  const { hardViolations, metrics: m, candidates, bestSeed } = solve.result;

  return (
    <section className="card scoreboard" data-testid="scoreboard" aria-labelledby="scoreboard-heading">
      <h2 id="scoreboard-heading">Scoreboard</h2>
      <div className="sb-tiles">
        <div className={hardViolations === 0 ? "sb-tile sb-ok" : "sb-tile sb-bad"} data-testid="tile-broken">
          <span className="sb-label">Broken hard rules</span>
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
            <span className="sb-label">Pinned guests kept at their table</span>
            <span className="sb-value">{m.pinsKept}</span>
          </div>
        )}
        {candidates.length === 0 || editing ? (
          <div className="sb-tile sb-runs" data-testid="tile-runs">
            <span className="sb-label">Manual edit</span>
            <span className="sb-edit-note">{editing ? "Unsaved changes" : "Saved by hand, not from the solver"}</span>
          </div>
        ) : (
        <div className="sb-tile sb-runs" data-testid="tile-runs">
          <span className="sb-label">{demo ? "Solver runs" : "4 attempts, best kept"}</span>
          <ul>
            {candidates.map((c) => (
              <li key={c.seed} className={c.seed === bestSeed ? "sb-best" : undefined}>
                {`${demo ? "seed" : "attempt"} ${c.seed}: ${c.score}`}
                {c.hardViolations > 0 && ` · ${c.hardViolations} broken`}
                {c.seed === bestSeed && " (best)"}
              </li>
            ))}
          </ul>
          {demo && <span className="sb-caption">Best of 4 parallel runs on AWS Step Functions + Lambda</span>}
        </div>
        )}
      </div>
    </section>
  );
}
