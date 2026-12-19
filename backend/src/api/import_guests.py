"""POST /events/{eventId}/guests (ARCHITECTURE.md §6, AP3). Imports the guest CSV once."""

from api.deps import get_repo
from api.http import (
    ApiError,
    handle_errors,
    item_expires_at,
    json_response,
    parse_json_body,
    path_param,
    require_token,
    to_jsonable,
)
from api.log import log_event, now_iso
from api.repo import ConditionalCheckFailed, event_pk
from seating.csv_import import parse_guests_csv, summarize_guests
from seating.models import Problem, guest_to_dict, table_from_dict
from seating.validate import validate_problem


@handle_errors("POST /events/{eventId}/guests")
def handler(event, context):
    event_id = path_param(event, "eventId")
    repo = get_repo()
    meta = repo.get_event_meta(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    require_token(event, meta)

    body = parse_json_body(event, max_bytes=200_000)
    csv_text = body.get("csv")
    if not isinstance(csv_text, str) or not csv_text:
        raise ApiError(400, "BAD_REQUEST", "Field csv must be a non-empty string")

    guests = parse_guests_csv(csv_text)
    tables = tuple(table_from_dict(t) for t in to_jsonable(meta["tables"]))
    validate_problem(Problem(tables, tuple(guests), ()))

    summary = summarize_guests(guests)
    guest_dicts = [guest_to_dict(g) for g in guests]
    item = {
        "PK": event_pk(event_id),
        "SK": "GUESTS",
        "entity": "GUEST_LIST",
        "guests": guest_dicts,
        "summary": summary,
        "version": 0,
        "createdAt": now_iso(),
        "expiresAt": item_expires_at(meta),
    }
    try:
        repo.put_guests(event_id, item, len(guests))
    except ConditionalCheckFailed as exc:
        raise ApiError(
            409,
            "GUESTS_ALREADY_IMPORTED",
            "Guests are already imported for this event. Create a new event to start over.",
        ) from exc

    log_event(
        "guests_imported", eventId=event_id, guests=len(guests), households=summary["households"]
    )
    return json_response(
        201, {"guestCount": len(guests), "summary": summary, "guests": guest_dicts}
    )
