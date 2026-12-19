"""Manual plans (R2 F6): assignment validation and the synchronous DONE SOLVE# write."""

import secrets
from datetime import UTC, datetime

from api.http import ApiError, item_expires_at
from api.log import log_event
from api.repo import event_pk
from api.views import region, solve_view
from seating.scoring import assignment_to_tables, evaluate


def check_assignment(problem, raw) -> dict[str, str]:
    """Exactly every guest id mapped to a known table id, else 422 INVALID_ASSIGNMENT."""
    if not isinstance(raw, dict):
        raise ApiError(422, "INVALID_ASSIGNMENT", "assignment must be an object of guest to table")
    guest_ids = {g.id for g in problem.guests}
    table_ids = {t.id for t in problem.tables}
    if set(raw) != guest_ids:
        raise ApiError(422, "INVALID_ASSIGNMENT", "assignment must seat every guest exactly once")
    if any(not isinstance(v, str) or v not in table_ids for v in raw.values()):
        raise ApiError(422, "INVALID_ASSIGNMENT", "assignment uses an unknown table id")
    return dict(raw)


def evaluate_assignment(problem, raw):
    assignment = check_assignment(problem, raw)
    return assignment, evaluate(problem, assignment)


def save_manual(repo, event_id: str, meta: dict, problem, raw) -> dict:
    """Validate, evaluate and write a DONE SOLVE# item with source "manual"; returns SolveView."""
    if problem is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    if not problem.guests:
        raise ApiError(409, "GUESTS_NOT_IMPORTED", "Import guests before saving a plan.")
    assignment, ev = evaluate_assignment(problem, raw)
    now = datetime.now(UTC)
    stamp = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    run_id = "r" + now.strftime("%Y%m%dT%H%M%SZ") + "-" + secrets.token_hex(3)
    item = {
        "PK": event_pk(event_id),
        "SK": "SOLVE#" + run_id,
        "entity": "SOLVE",
        "runId": run_id,
        "status": "DONE",
        "source": "manual",
        "seed": None,
        "executionArn": None,
        "startedAt": stamp,
        "finishedAt": stamp,
        "result": {
            "bestSeed": None,
            "source": "manual",
            "score": ev.score,
            "hardViolations": ev.hard_violations,
            "violations": ev.violations,
            "assignment": assignment_to_tables(problem, assignment),
            "metrics": ev.metrics,
            "candidates": [],
        },
        "error": None,
        "expiresAt": item_expires_at(meta),
    }
    repo.put_solve(event_id, item)
    log_event(
        "manual_plan_saved",
        eventId=event_id,
        runId=run_id,
        score=ev.score,
        hardViolations=ev.hard_violations,
    )
    return solve_view(item, region())
