"""POST /events/{eventId}/constraints (ARCHITECTURE.md §4.7, §6, AP4). Adds one rule.

Kinds APART and TOGETHER take 2 guest ids; PIN (R2 F2) takes 1 guest id and a tableId."""

from api.deps import get_repo
from api.http import (
    ApiError,
    handle_errors,
    item_expires_at,
    json_response,
    parse_json_body,
    path_param,
    require_token,
)
from api.log import log_event, now_iso
from api.repo import event_pk
from api.views import constraint_view
from seating.validate import validate_new_constraint


@handle_errors("POST /events/{eventId}/constraints")
def handler(event, context):
    event_id = path_param(event, "eventId")
    repo = get_repo()
    meta = repo.get_event_meta(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    require_token(event, meta)
    body = parse_json_body(event)

    kind = body.get("kind")
    guest_ids = body.get("guestIds")
    table_id = body.get("tableId")

    problem = repo.load_problem(event_id)
    if problem is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    if not problem.guests:
        raise ApiError(409, "GUESTS_NOT_IMPORTED", "Import guests before adding rules.")

    # ValidationError is mapped by handle_errors via status_for (409 duplicate, 422 others).
    constraint = validate_new_constraint(problem, kind, guest_ids, table_id)

    item = {
        "PK": event_pk(event_id),
        "SK": "CON#" + constraint.id,
        "entity": "CONSTRAINT",
        "constraintId": constraint.id,
        "kind": constraint.kind,
        "guestIds": list(constraint.guest_ids),
        **({"tableId": constraint.table_id} if constraint.kind == "PIN" else {}),
        "createdAt": now_iso(),
        "expiresAt": item_expires_at(meta),
    }
    repo.put_constraint(event_id, item)

    log_event("constraint_added", eventId=event_id, constraintId=constraint.id, kind=kind)
    return json_response(201, {"constraint": constraint_view(item)})
