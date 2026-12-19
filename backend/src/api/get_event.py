"""GET /events/{eventId} (ARCHITECTURE.md §6)."""

import os

from api.deps import get_repo
from api.http import ApiError, handle_errors, json_response, path_param, require_read_access
from api.views import event_view, region


@handle_errors("GET /events/{eventId}")
def handler(event, context):
    event_id = path_param(event, "eventId")
    repo = get_repo()
    meta, guests_item, constraint_items = repo.get_event_items(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    require_read_access(event, meta)
    latest = repo.get_latest_solve(event_id)
    view = event_view(meta, guests_item, constraint_items, latest, region())
    view["features"] = {
        "aiRules": os.environ.get("AI_RULES_ENABLED") == "true",
        "workflowType": os.environ.get("WORKFLOW_TYPE", "STANDARD"),
    }
    return json_response(200, {"event": view})
