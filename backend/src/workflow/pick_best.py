"""workflow.pick_best: keeps the best candidate, writes DONE.

With CPSAT_FALLBACK=1 a best plan that still breaks a hard rule is not written as DONE: it is
held in `pendingResult` (the run stays RUNNING) for the CP-SAT fallback state. If that state
fails, this function is called again with `finalizePending` and promotes the held plan.
"""

import os

from api.deps import get_repo
from api.http import to_jsonable
from api.log import log_event, now_iso
from seating.search import pick_best


def finalize_pending(event):
    """The fallback step failed: promote the stored annealing plan, flagged."""
    event_id, run_id = event["eventId"], event["runId"]
    repo = get_repo()
    item = repo.get_solve(event_id, run_id) or {}
    pending = to_jsonable(item.get("pendingResult"))
    if pending:
        result = {**pending, "fallbackTimedOut": True}
        repo.update_solve(
            event_id,
            run_id,
            {"status": "DONE", "finishedAt": now_iso(), "result": result, "pendingResult": None},
        )
        log_event("fallback_failed", eventId=event_id, runId=run_id)
    return {"eventId": event_id, "runId": run_id}


def handler(event, context):
    if event.get("finalizePending"):
        return finalize_pending(event)
    event_id = event["eventId"]
    run_id = event["runId"]
    candidates = event["candidates"]
    best = pick_best(candidates)
    summaries = sorted(
        (
            {
                "seed": c["seed"],
                "score": c["score"],
                "hardViolations": c["hardViolations"],
                "elapsedMs": c["elapsedMs"],
            }
            for c in candidates
        ),
        key=lambda c: c["seed"],
    )
    result = {
        "bestSeed": best["seed"],
        "solver": "annealing",
        "score": best["score"],
        "hardViolations": best["hardViolations"],
        "violations": best["violations"],
        "assignment": best["assignment"],
        "metrics": best["metrics"],
        "candidates": summaries,
    }
    fallback = os.environ.get("CPSAT_FALLBACK") == "1" and best["hardViolations"] > 0
    if fallback:
        get_repo().update_solve(event_id, run_id, {"pendingResult": result})
    else:
        get_repo().update_solve(
            event_id, run_id, {"status": "DONE", "finishedAt": now_iso(), "result": result}
        )
    log_event(
        "best_selected",
        eventId=event_id,
        runId=run_id,
        bestSeed=best["seed"],
        score=best["score"],
        hardViolations=best["hardViolations"],
        fallback=fallback,
        seedScores=[[c["seed"], c["score"], c["hardViolations"]] for c in summaries],
    )
    return {
        "eventId": event_id,
        "runId": run_id,
        "bestSeed": best["seed"],
        "score": best["score"],
        "hardViolations": best["hardViolations"],
    }
