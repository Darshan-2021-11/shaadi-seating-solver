"""workflow.mark_failed (ARCHITECTURE.md §7.3, AP8): records a failed solve."""

import json

from api.deps import get_repo
from api.log import log_event, now_iso

MAX_MESSAGE = 300


def _message(cause) -> str:
    if isinstance(cause, str):
        try:
            parsed = json.loads(cause)
        except ValueError:
            parsed = None
        if isinstance(parsed, dict) and "errorMessage" in parsed:
            return str(parsed["errorMessage"])
    return str(cause or "Unknown error")


def handler(event, context):
    event_id = event["eventId"]
    run_id = event["runId"]
    err = event.get("error") or {}
    code = "PROBLEM_INVALID" if err.get("Error") == "ProblemInvalid" else "SOLVER_FAILED"
    message = _message(err.get("Cause"))[:MAX_MESSAGE]
    get_repo().update_solve(
        event_id,
        run_id,
        {"status": "FAILED", "finishedAt": now_iso(), "error": {"code": code, "message": message}},
    )
    log_event("solve_failed", eventId=event_id, runId=run_id, code=code)
    return {"runId": run_id, "status": "FAILED"}
