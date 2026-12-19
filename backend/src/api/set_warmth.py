"""POST /events/{eventId}/tables/{tableId}/warmth (stretch T09, "Heater tripped").

Toggles one table between "warm" and "neutral". Draughty tables have no heater.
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
)
from api.log import log_event
from api.repo import event_pk
from api.views import event_view, region

ALLOWED = ("warm", "neutral")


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
        raise ApiError(422, "INVALID_EVENT", 'warmth must be "warm" or "neutral"')
    if tables[index].get("warmth") == "draughty":
        raise ApiError(422, "INVALID_EVENT", "Draughty tables have no heater")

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
