"""workflow.prepare (ARCHITECTURE.md §7.3): checks the problem before the Map state."""

from api.deps import get_repo
from api.log import log_event
from seating.errors import ValidationError
from seating.validate import validate_problem
from workflow.previous import previous_plan


class ProblemInvalid(Exception):
    """Its class name becomes the Step Functions error name."""


def handler(event, context):
    event_id = event["eventId"]
    problem = get_repo().load_problem(event_id)
    if problem is None or not problem.guests:
        raise ProblemInvalid("GUESTS_NOT_IMPORTED: Import guests before solving")
    try:
        validate_problem(problem)
    except ValidationError as exc:
        raise ProblemInvalid(f"{exc.code}: {exc.message}") from exc
    try:
        keep, previous = previous_plan(get_repo(), event_id, event["runId"])
    except RuntimeError as exc:
        raise ProblemInvalid(f"KEEP_SEATS_NOT_FOUND: {exc}") from exc
    log_event(
        "problem_prepared",
        eventId=event_id,
        runId=event["runId"],
        guests=len(problem.guests),
        tables=len(problem.tables),
        constraints=len(problem.constraints),
        keepSeatsFrom=keep,
        keptGuests=sum(1 for g in problem.guests if previous and g.id in previous),
    )
    return {
        "eventId": event["eventId"],
        "runId": event["runId"],
        "seeds": event["seeds"],
        "iterations": event["iterations"],
    }
