"""workflow.prepare (ARCHITECTURE.md §7.3): checks the problem before the Map state."""

from api.deps import get_repo
from api.log import log_event
from seating.errors import ValidationError
from seating.validate import validate_problem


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
    log_event(
        "problem_prepared",
        eventId=event_id,
        runId=event["runId"],
        guests=len(problem.guests),
        tables=len(problem.tables),
        constraints=len(problem.constraints),
    )
    return {
        "eventId": event["eventId"],
        "runId": event["runId"],
        "seeds": event["seeds"],
        "iterations": event["iterations"],
    }
