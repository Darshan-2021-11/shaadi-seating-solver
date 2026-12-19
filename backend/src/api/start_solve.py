"""POST /events/{eventId}/solves (ARCHITECTURE.md §6, §7.2, AP5). Starts the solve workflow.

Optional body `{"keepSeatsFrom": runId}` (R2 F3): re-solve starting from that DONE run's plan
with the MOVE_PENALTY term on. The run id is stored on the new SOLVE item, where the workers
read it."""

import json
import os
import secrets
from datetime import UTC, datetime

from api.deps import get_repo, get_sfn
from api.http import (
    ApiError,
    handle_errors,
    item_expires_at,
    json_response,
    parse_json_body,
    path_param,
    require_token,
)
from api.log import log_event
from api.manual_plan import save_manual
from api.repo import event_pk
from api.views import region, solve_view
from seating.validate import validate_problem

SEEDS = [1, 2, 3, 4]
ITERATIONS = 20000
START_FAILED_MESSAGE = "Could not start the solver workflow"


@handle_errors("POST /events/{eventId}/solves")
def handler(event, context):
    event_id = path_param(event, "eventId")
    repo = get_repo()
    meta = repo.get_event_meta(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    require_token(event, meta)
    body = parse_json_body(event)
    if "manualAssignment" in body:  # R2 F6: synchronous manual save, no workflow
        problem = repo.load_problem(event_id)
        solve = save_manual(repo, event_id, meta, problem, body["manualAssignment"])
        return json_response(201, {"solve": solve})
    keep = body.get("keepSeatsFrom")
    if keep is not None and (not isinstance(keep, str) or not keep):
        raise ApiError(400, "BAD_REQUEST", "Field keepSeatsFrom must be a run id string")

    problem = repo.load_problem(event_id)
    if problem is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    if not problem.guests:
        raise ApiError(409, "GUESTS_NOT_IMPORTED", "Import guests before solving.")
    validate_problem(problem)  # ValidationError -> 422 via handle_errors
    if keep is not None:
        prev = repo.get_solve(event_id, keep)
        if prev is None:
            raise ApiError(404, "NOT_FOUND", "Solve run to keep seats from not found")
        if prev.get("status") != "DONE" or not prev.get("result"):
            raise ApiError(422, "SOLVE_NOT_DONE", "Keep seats only from a finished plan")

    now = datetime.now(UTC)
    run_id = "r" + now.strftime("%Y%m%dT%H%M%SZ") + "-" + secrets.token_hex(3)
    item = {
        "PK": event_pk(event_id),
        "SK": "SOLVE#" + run_id,
        "entity": "SOLVE",
        "runId": run_id,
        "status": "RUNNING",
        "executionArn": None,
        "startedAt": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "finishedAt": None,
        "result": None,
        "error": None,
        "expiresAt": item_expires_at(meta),
    }
    if keep is not None:
        item["keepSeatsFrom"] = keep
    repo.put_solve(event_id, item)

    execution_input = {
        "eventId": event_id,
        "runId": run_id,
        "seeds": SEEDS,
        "iterations": ITERATIONS,
    }
    if keep is not None:
        execution_input["keepSeatsFrom"] = keep
    try:
        arn = get_sfn().start_execution(
            stateMachineArn=os.environ["STATE_MACHINE_ARN"],
            name=run_id,
            input=json.dumps(execution_input),
        )["executionArn"]
    except Exception as exc:
        repo.update_solve(
            event_id,
            run_id,
            {
                "status": "FAILED",
                "finishedAt": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "error": {"code": "SOLVER_START_FAILED", "message": START_FAILED_MESSAGE},
            },
        )
        raise ApiError(500, "SOLVER_START_FAILED", START_FAILED_MESSAGE) from exc

    repo.update_solve(event_id, run_id, {"executionArn": arn})
    item["executionArn"] = arn
    log_event(
        "solve_started", eventId=event_id, runId=run_id, executionArn=arn, keepSeatsFrom=keep
    )
    return json_response(202, {"solve": solve_view(item, region())})
