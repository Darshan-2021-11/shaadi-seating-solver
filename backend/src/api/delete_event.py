"""DELETE /events/{eventId} (ARCHITECTURE.md §6, AP10).

Deletes every item of one event (META, GUESTS, CON#*, SOLVE#*), META last so a
half-finished delete can be retried with the same token. A running solve is not
stopped; its later write fails because the SOLVE# item is gone, which is accepted.
"""

from api.deps import get_repo
from api.http import ApiError, handle_errors, json_response, path_param, require_token
from api.log import log_event


@handle_errors("DELETE /events/{eventId}")
def handler(event, context):
    event_id = path_param(event, "eventId")
    repo = get_repo()
    meta = repo.get_event_meta(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    require_token(event, meta)

    count = repo.delete_event(event_id)

    log_event("event_deleted", eventId=event_id, itemCount=count)
    return json_response(200, {"deleted": event_id})
