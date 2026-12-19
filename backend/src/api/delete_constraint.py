"""DELETE /events/{eventId}/constraints/{constraintId} (ARCHITECTURE.md §6, AP9).

Removes one rule. Stored solve results are left as they are.
"""

from api.deps import get_repo
from api.http import ApiError, handle_errors, json_response, path_param, require_token
from api.log import log_event


@handle_errors("DELETE /events/{eventId}/constraints/{constraintId}")
def handler(event, context):
    event_id = path_param(event, "eventId")
    repo = get_repo()
    meta = repo.get_event_meta(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    require_token(event, meta)
    constraint_id = path_param(event, "constraintId")

    if not repo.delete_constraint(event_id, constraint_id):
        raise ApiError(404, "NOT_FOUND", "Rule not found")

    log_event("constraint_deleted", eventId=event_id, constraintId=constraint_id)
    return json_response(200, {"deleted": constraint_id})
