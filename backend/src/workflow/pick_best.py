"""workflow.pick_best (ARCHITECTURE.md §7.3, AP8): keeps the best candidate, writes DONE."""

from api.deps import get_repo
from api.log import log_event, now_iso
from seating.search import pick_best


def handler(event, context):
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
        "score": best["score"],
        "hardViolations": best["hardViolations"],
        "violations": best["violations"],
        "assignment": best["assignment"],
        "metrics": best["metrics"],
        "candidates": summaries,
    }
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
        seedScores=[[c["seed"], c["score"], c["hardViolations"]] for c in summaries],
    )
    return {
        "runId": run_id,
        "bestSeed": best["seed"],
        "score": best["score"],
        "hardViolations": best["hardViolations"],
    }
