"""POST /events/{eventId}/guests/rsvp (R2 F3, AP11). Late RSVP: add and remove guests.

Body `{"add": [GuestRow], "remove": [guestId]}`. New guests get new ids (never reused).
Removing a guest also deletes the rules that name them. The GUESTS item is rewritten under an
optimistic `version`; a concurrent change returns 409 CONFLICT.
"""

from api.deps import get_repo
from api.http import (
    ApiError,
    handle_errors,
    json_response,
    parse_json_body,
    path_param,
    require_token,
    to_jsonable,
)
from api.log import log_event
from api.repo import ConditionalCheckFailed, constraint_item_to_dict
from seating.csv_import import MAX_GUESTS, guest_from_row, summarize_guests
from seating.errors import ValidationError
from seating.models import (
    Problem,
    constraint_from_dict,
    guest_from_dict,
    guest_to_dict,
    table_from_dict,
)
from seating.validate import validate_problem


def _guest_num(gid: str) -> int:
    digits = gid[1:]
    return int(digits) if gid.startswith("g") and digits.isdigit() else 0


def _str_list(body: dict, key: str, kind) -> list:
    value = body.get(key, [])
    if value is None:
        value = []
    if not isinstance(value, list) or not all(isinstance(v, kind) for v in value):
        raise ApiError(400, "BAD_REQUEST", f"Field {key} must be a list")
    return value


@handle_errors("POST /events/{eventId}/guests/rsvp")
def handler(event, context):
    event_id = path_param(event, "eventId")
    repo = get_repo()
    meta = repo.get_event_meta(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    require_token(event, meta)
    body = parse_json_body(event)
    add_rows = _str_list(body, "add", object)
    remove = list(dict.fromkeys(_str_list(body, "remove", str)))  # dedupe, keep order
    if not add_rows and not remove:
        raise ApiError(400, "BAD_REQUEST", "Nothing to change: add or remove at least 1 guest")

    meta, guests_item, constraint_items = repo.get_event_items(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    if guests_item is None:
        raise ApiError(409, "GUESTS_NOT_IMPORTED", "Import guests before a late RSVP.")
    version = int(guests_item.get("version") or 0)
    old_guests = [guest_from_dict(g) for g in to_jsonable(guests_item["guests"])]
    known = {g.id for g in old_guests}
    for gid in remove:
        if gid not in known:
            raise ValidationError("UNKNOWN_GUEST", f"Unknown guest {gid}")

    last = max(
        [int(guests_item.get("lastGuestNum") or 0)] + [_guest_num(g.id) for g in old_guests]
    )
    added = [
        guest_from_row(row, f"g{last + i + 1:03d}", f"add[{i}]") for i, row in enumerate(add_rows)
    ]
    removed = set(remove)
    guests = [g for g in old_guests if g.id not in removed] + added
    if len(guests) > MAX_GUESTS:
        raise ValidationError(
            "INVALID_EVENT", f"An event can have at most {MAX_GUESTS} guests (got {len(guests)})"
        )

    kept_items, dropped_ids = [], []
    for item in constraint_items:
        if removed.intersection(item["guestIds"]):
            dropped_ids.append(item["constraintId"])
        else:
            kept_items.append(item)
    tables = tuple(table_from_dict(t) for t in to_jsonable(meta["tables"]))
    constraints = tuple(constraint_from_dict(constraint_item_to_dict(c)) for c in kept_items)
    if not guests:
        raise ValidationError("NO_GUESTS", "A late RSVP cannot remove every guest")
    validate_problem(Problem(tables, tuple(guests), constraints))  # seat checks, pins -> 422

    summary = summarize_guests(guests)
    try:
        repo.update_guests(
            event_id,
            {
                "guests": [guest_to_dict(g) for g in guests],
                "summary": summary,
                "lastGuestNum": max([last] + [_guest_num(g.id) for g in added]),
            },
            version,
            len(guests),
        )
    except ConditionalCheckFailed as exc:
        raise ApiError(
            409, "CONFLICT", "The guest list changed at the same time. Reload and try again."
        ) from exc
    deleted = repo.delete_constraints(event_id, dropped_ids)

    log_event(
        "rsvp_applied",
        eventId=event_id,
        added=len(added),
        removed=len(removed),
        removedConstraints=len(deleted),
        guests=len(guests),
        version=version + 1,
    )
    return json_response(
        200,
        {
            "guestCount": len(guests),
            "summary": summary,
            "added": [guest_to_dict(g) for g in added],
            "removed": remove,
            "removedConstraints": dropped_ids,
        },
    )
