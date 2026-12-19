"""POST /events/{eventId}/tables/{tableId}/warmth (stretch T09, "Heater tripped"; R2 F8).

Sets one table to "warm", "neutral" or "draughty". Draughty is refused (422
CONFLICTING_CONSTRAINTS) while an elder's household is pinned to that table.
The caller presses Find seating plan again to re-solve (no automatic re-solve).
"""

from botocore.exceptions import ClientError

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
from api.repo import constraint_item_to_dict, event_pk
from api.views import event_view, region
from seating.errors import ValidationError
from seating.models import Problem, constraint_from_dict, guest_from_dict, table_from_dict
from seating.scoring import build_units

ALLOWED = ("warm", "neutral", "draughty")


def _check_no_pinned_elder(repo, event_id: str, table_id: str) -> None:
    meta, guests_item, constraint_items = repo.get_event_items(event_id)
    pins = [c for c in constraint_items if c.get("kind") == "PIN" and c.get("tableId") == table_id]
    if not pins or guests_item is None:
        return
    problem = Problem(
        tuple(table_from_dict(t) for t in to_jsonable(meta["tables"])),
        tuple(guest_from_dict(g) for g in to_jsonable(guests_item["guests"])),
        tuple(constraint_from_dict(constraint_item_to_dict(c)) for c in constraint_items),
    )
    pinned = {gid for c in pins for gid in c["guestIds"]}
    if any(pinned.intersection(u.guest_ids) for u in build_units(problem) if u.has_elder):
        raise ValidationError(
            "CONFLICTING_CONSTRAINTS",
            "An elder is pinned to this table, so it cannot be draughty. Unpin them first.",
        )


@handle_errors("POST /events/{eventId}/tables/{tableId}/warmth")
def handler(event, context):
    event_id = path_param(event, "eventId")
    table_id = path_param(event, "tableId")
    repo = get_repo()
    meta = repo.get_event_meta(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    require_token(event, meta)

    tables = meta.get("tables", [])
    index = next((i for i, t in enumerate(tables) if t.get("id") == table_id), None)
    if index is None:
        raise ApiError(404, "NOT_FOUND", "Table not found")

    warmth = parse_json_body(event).get("warmth")
    if warmth not in ALLOWED:
        raise ApiError(422, "INVALID_EVENT", 'warmth must be "warm", "neutral" or "draughty"')
    if warmth == "draughty":
        _check_no_pinned_elder(repo, event_id, table_id)

    try:
        repo.table.update_item(
            Key={"PK": event_pk(event_id), "SK": "META"},
            UpdateExpression=f"SET tables[{index}].warmth = :w",
            ConditionExpression=f"tables[{index}].id = :tid",
            ExpressionAttributeValues={":w": warmth, ":tid": table_id},
        )
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            raise ApiError(404, "NOT_FOUND", "Table not found") from exc
        raise

    log_event("warmth_changed", eventId=event_id, tableId=table_id, warmth=warmth)
    meta, guests_item, constraint_items = repo.get_event_items(event_id)
    latest = repo.get_latest_solve(event_id)
    return json_response(
        200, {"event": event_view(meta, guests_item, constraint_items, latest, region())}
    )
