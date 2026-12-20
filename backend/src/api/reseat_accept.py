"""POST /events/{eventId}/reseat-preview/{runId}/accept. Makes a previewed re-seat the plan.

Writes a NEW DONE SOLVE# item (so it is the newest plan) and marks the preview ACCEPTED. 409
STALE_PREVIEW when the guest list, hall, rules or current plan changed since the preview.
Accepting twice returns the same plan.
"""

import secrets
from datetime import UTC, datetime

from api.deps import get_repo
from api.http import (
    ApiError,
    handle_errors,
    item_expires_at,
    json_response,
    path_param,
    require_token,
    to_jsonable,
)
from api.log import log_event
from api.repo import event_pk
from api.views import region, solve_view, tables_assignment
from seating.scoring import assignment_to_tables, evaluate

STALE = "The guests, hall or rules changed after this preview. Preview the re-seat again."


def _guest_to_table(item: dict) -> dict[str, str]:
    return {
        gid: tid
        for tid, gids in tables_assignment(to_jsonable(item["result"]["assignment"])).items()
        for gid in gids
    }


@handle_errors("POST /events/{eventId}/reseat-preview/{runId}/accept")
def handler(event, context):
    event_id = path_param(event, "eventId")
    preview_id = path_param(event, "runId")
    repo = get_repo()
    meta = repo.get_event_meta(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    require_token(event, meta)
    prev = repo.get_solve(event_id, preview_id)
    if prev is None or prev.get("source") != "reseat":
        raise ApiError(404, "NOT_FOUND", "Preview not found")
    if prev["status"] == "ACCEPTED":
        done = repo.get_solve(event_id, prev["acceptedRunId"])
        return json_response(200, {"solve": solve_view(done, region())})
    if prev["status"] != "PREVIEW":
        raise ApiError(409, "STALE_PREVIEW", STALE)

    base = repo.get_latest_live_solve(event_id)
    if base is None or base["runId"] != prev["basedOn"] or base["status"] != "DONE":
        raise ApiError(409, "STALE_PREVIEW", STALE)
    problem = repo.load_problem(event_id)
    if problem is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    assignment = _guest_to_table(prev)
    if {g.id for g in problem.guests} != set(assignment):
        raise ApiError(409, "STALE_PREVIEW", STALE)
    try:
        ev = evaluate(problem, assignment, _guest_to_table(base))
    except ValueError as exc:  # a table was removed
        raise ApiError(409, "STALE_PREVIEW", STALE) from exc
    if ev.hard_violations:
        raise ApiError(409, "STALE_PREVIEW", STALE)

    now = datetime.now(UTC)
    stamp = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    run_id = "r" + now.strftime("%Y%m%dT%H%M%SZ") + "-" + secrets.token_hex(3)
    item = {
        "PK": event_pk(event_id),
        "SK": "SOLVE#" + run_id,
        "entity": "SOLVE",
        "runId": run_id,
        "status": "DONE",
        "source": "reseat",
        "acceptedFrom": preview_id,
        "executionArn": None,
        "startedAt": stamp,
        "finishedAt": stamp,
        "result": {
            "bestSeed": None,
            "source": "reseat",
            "solver": "cpsat",
            "score": ev.score,
            "hardViolations": 0,
            "violations": [],
            "assignment": assignment_to_tables(problem, assignment),
            "metrics": ev.metrics,
            "candidates": [],
        },
        "error": None,
        "expiresAt": item_expires_at(meta),
    }
    repo.put_solve(event_id, item)
    repo.update_solve(event_id, preview_id, {"status": "ACCEPTED", "acceptedRunId": run_id})
    log_event("reseat_accepted", eventId=event_id, runId=run_id, previewId=preview_id)
    return json_response(200, {"solve": solve_view(item, region())})
