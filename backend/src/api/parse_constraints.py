"""POST /events/{eventId}/constraints/parse (R2 contract F1). Proposes rules; saves nothing."""

from api import bedrock_parse as bp
from api.deps import get_repo
from api.http import (
    ApiError,
    handle_errors,
    json_response,
    parse_json_body,
    path_param,
    require_token,
)
from api.log import log_event


@handle_errors("POST /events/{eventId}/constraints/parse")
def handler(event, context):
    event_id = path_param(event, "eventId")
    repo = get_repo()
    meta = repo.get_event_meta(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    require_token(event, meta)
    body = parse_json_body(event)

    text = body.get("text")
    if not isinstance(text, str) or not text.strip() or len(text) > 500:
        raise ApiError(422, "INVALID_TEXT", "Text must be 1 to 500 characters.")
    text = text.strip()

    problem = repo.load_problem(event_id)
    if problem is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    if not problem.guests:
        raise ApiError(409, "GUESTS_NOT_IMPORTED", "Import guests before adding rules.")

    mid = bp.model_id()
    raw, usage, latency = bp.call_model(
        bp.get_client(),
        mid,
        bp.SYSTEM_PROMPT,
        bp.build_user_prompt(problem.guests, problem.tables, text),
    )
    log_event(
        "parse_model_call",
        eventId=event_id,
        modelId=mid,
        inputTokens=usage.get("inputTokens"),
        outputTokens=usage.get("outputTokens"),
        latencyMs=latency,
    )
    proposals, unmatched = bp.validate_output(raw, problem.guests)
    log_event("parse_done", eventId=event_id, proposals=len(proposals), unmatched=len(unmatched))
    return json_response(200, {"proposals": proposals, "unmatched": unmatched})
