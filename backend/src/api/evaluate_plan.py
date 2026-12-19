"""POST /events/{eventId}/evaluate (R2 F6). Scores an assignment; reads only, never writes."""

from api.deps import get_repo
from api.http import (
    ApiError,
    handle_errors,
    json_response,
    parse_json_body,
    path_param,
    require_token,
)
from api.manual_plan import evaluate_assignment


@handle_errors("POST /events/{eventId}/evaluate")
def handler(event, context):
    event_id = path_param(event, "eventId")
    repo = get_repo()
    meta = repo.get_event_meta(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    require_token(event, meta)
    raw = parse_json_body(event).get("assignment")
    problem = repo.load_problem(event_id)
    if problem is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    _, ev = evaluate_assignment(problem, raw)
    return json_response(
        200, {"metrics": ev.metrics, "score": ev.score, "violations": ev.violations}
    )
