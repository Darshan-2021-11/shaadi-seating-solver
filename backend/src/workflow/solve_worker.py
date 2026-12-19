"""workflow.solve_worker (ARCHITECTURE.md §7.3): one seeded solver run inside the Map state."""

from api.deps import get_repo
from api.log import log_event
from seating.search import solution_to_candidate, solve
from workflow.previous import previous_plan


def handler(event, context):
    event_id = event["eventId"]
    problem = get_repo().load_problem(event_id)
    if problem is None:
        raise RuntimeError("Event not found")
    keep, previous = previous_plan(get_repo(), event_id, event.get("runId"))
    sol = solve(
        problem, seed=int(event["seed"]), iterations=int(event["iterations"]), previous=previous
    )
    cand = solution_to_candidate(sol, problem)
    log_event(
        "seed_solved",
        eventId=event_id,
        seed=cand["seed"],
        score=cand["score"],
        hardViolations=cand["hardViolations"],
        elapsedMs=cand["elapsedMs"],
        keepSeatsFrom=keep,
        guestsMoved=cand["metrics"]["guestsMoved"],
        pinsKept=cand["metrics"]["pinsKept"],
    )
    return cand
