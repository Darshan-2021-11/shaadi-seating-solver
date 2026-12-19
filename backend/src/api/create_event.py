"""POST /events (ARCHITECTURE.md §6)."""

import secrets

from api.deps import get_repo
from api.http import (
    expires_at,
    expires_at_for_end_date,
    handle_errors,
    hash_token,
    json_response,
    parse_json_body,
)
from api.log import log_event, now_iso
from api.repo import event_pk
from api.views import event_view, region
from seating.models import table_to_dict
from seating.validate import validate_end_date, validate_event_input


@handle_errors("POST /events")
def handler(event, context):
    body = parse_json_body(event)
    name, tables = validate_event_input(body.get("name"), body.get("tables"))
    end_date = validate_end_date(body.get("endDate"))
    event_id = secrets.token_urlsafe(16)
    token = secrets.token_urlsafe(32)
    meta = {
        "PK": event_pk(event_id),
        "SK": "META",
        "entity": "EVENT",
        "eventId": event_id,
        "name": name,
        "tables": [table_to_dict(t) for t in tables],
        "editTokenHash": hash_token(token),
        "guestCount": 0,
        "constraintCount": 0,
        "createdAt": now_iso(),
        "expiresAt": expires_at_for_end_date(end_date) if end_date else expires_at(),
    }
    if end_date:
        meta["endDate"] = end_date.isoformat()
    get_repo().put_event(meta)
    log_event("event_created", eventId=event_id, tables=len(tables))
    return json_response(
        201,
        {
            "eventId": event_id,
            "editToken": token,
            "event": event_view(meta, None, [], None, region()),
        },
    )
