"""PATCH /events/{eventId} (ARCHITECTURE.md §6, R2 F7): change the event end date.

Rewrites expiresAt on every item of the event (META, GUESTS, CON#*, SOLVE#*).
"""

from api.deps import get_repo
from api.http import (
    ApiError,
    expires_at_for_end_date,
    handle_errors,
    json_response,
    parse_json_body,
    path_param,
    require_token,
)
from api.log import log_event
from api.views import event_view, region
from seating.validate import validate_end_date


@handle_errors("PATCH /events/{eventId}")
def handler(event, context):
    event_id = path_param(event, "eventId")
    repo = get_repo()
    meta = repo.get_event_meta(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    require_token(event, meta)
    body = parse_json_body(event)
    end_date = validate_end_date(body.get("endDate"))
    if end_date is None:
        raise ApiError(422, "INVALID_EVENT", "endDate is required")
    expires = expires_at_for_end_date(end_date)
    count = repo.set_event_expiry(event_id, end_date.isoformat(), expires)
    log_event(
        "event_end_date_changed", eventId=event_id, endDate=end_date.isoformat(), itemCount=count
    )
    meta, guests_item, constraint_items = repo.get_event_items(event_id)
    latest = repo.get_latest_solve(event_id)
    return json_response(
        200, {"event": event_view(meta, guests_item, constraint_items, latest, region())}
    )
