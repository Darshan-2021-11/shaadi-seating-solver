"""POST /events/{eventId}/share (R2 F4): mint a read-only view token, replacing any old one."""

import secrets

from api.deps import get_repo
from api.http import ApiError, handle_errors, hash_token, json_response, path_param, require_token
from api.log import log_event


@handle_errors("POST /events/{eventId}/share")
def handler(event, context):
    event_id = path_param(event, "eventId")
    repo = get_repo()
    meta = repo.get_event_meta(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    require_token(event, meta)
    view_token = secrets.token_urlsafe(32)
    repo.set_view_token_hash(event_id, hash_token(view_token))
    log_event("event_shared", eventId=event_id)
    return json_response(201, {"viewToken": view_token})
