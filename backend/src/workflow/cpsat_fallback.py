"""workflow.cpsat_fallback: CP-SAT fallback for a full solve whose best annealing plan still
breaks a hard rule. Runs inside the cpsat Lambda (see cpsat_entry), after PickBest held the
annealing result back in `pendingResult`.

Outcomes, and the result stored (it is never worse than the annealing plan):
  - CP-SAT finds a plan with fewer hard violations (0): that plan, solver "cpsat-fallback".
  - CP-SAT proves no such plan exists: the annealing plan plus hardRulesImpossible.
  - CP-SAT times out without a plan: the annealing plan plus fallbackTimedOut.
"""

from api.deps import get_repo
from api.http import to_jsonable
from api.log import log_event, now_iso
from seating.cpsat import TIME_LIMIT_S, fallback_solve
from seating.scoring import assignment_to_tables, evaluate
from workflow.previous import previous_plan

IMPOSSIBLE_MESSAGE = (
    "No seating can satisfy every rule with this hall; the plan below breaks as few as possible."
)


def resolve(problem, pending: dict, previous, time_limit: float = TIME_LIMIT_S) -> dict:
    """The final result dict for `pending` (the annealing best), after the CP-SAT fallback."""
    hint = {gid: tid for tid, gids in pending["assignment"].items() for gid in gids}
    res = fallback_solve(problem, hint, previous, time_limit=time_limit)
    if res.assignment is not None:
        ev = evaluate(problem, res.assignment, previous)
        if ev.hard_violations < pending["hardViolations"]:
            return {
                "bestSeed": None,
                "solver": "cpsat-fallback",
                "score": ev.score,
                "hardViolations": ev.hard_violations,
                "violations": ev.violations,
                "assignment": assignment_to_tables(problem, res.assignment),
                "metrics": ev.metrics,
                "candidates": pending.get("candidates", []),
                "fallbackMs": round(res.seconds * 1000),
            }
        return {**pending, "fallbackMs": round(res.seconds * 1000)}
    if res.status == "INFEASIBLE":
        return {
            **pending,
            "hardRulesImpossible": True,
            "message": IMPOSSIBLE_MESSAGE,
            "fallbackMs": round(res.seconds * 1000),
        }
    return {**pending, "fallbackTimedOut": True, "fallbackMs": round(res.seconds * 1000)}


def handler(event, context):
    event_id, run_id = event["eventId"], event["runId"]
    repo = get_repo()
    item = repo.get_solve(event_id, run_id) or {}
    pending = to_jsonable(item.get("pendingResult"))
    if not pending:
        return {"eventId": event_id, "runId": run_id, "skipped": True}
    problem = repo.load_problem(event_id)
    _, previous = previous_plan(repo, event_id, run_id)
    result = resolve(problem, pending, previous)
    repo.update_solve(
        event_id,
        run_id,
        {"status": "DONE", "finishedAt": now_iso(), "result": result, "pendingResult": None},
    )
    log_event(
        "cpsat_fallback",
        eventId=event_id,
        runId=run_id,
        solver=result.get("solver"),
        hardBefore=pending["hardViolations"],
        hardAfter=result["hardViolations"],
        impossible=bool(result.get("hardRulesImpossible")),
        timedOut=bool(result.get("fallbackTimedOut")),
        ms=result.get("fallbackMs"),
    )
    return {"eventId": event_id, "runId": run_id, "hardViolations": result["hardViolations"]}
