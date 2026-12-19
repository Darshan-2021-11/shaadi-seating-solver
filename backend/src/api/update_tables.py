"""PUT /events/{eventId}/tables (R2 F8, AP15). Replace the hall after creation.

Rows with an existing `id` keep it; rows without one get the next free id (`lastTableNum` on META
keeps removed ids from being reused); existing ids missing from the list are removed. The write is
conditional on META (tables, guestCount, constraintCount unchanged since the read): a concurrent
change returns 409 CONFLICT. Stored plans are not touched.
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
from api.views import event_view, region
from seating.errors import ValidationError
from seating.models import (
    Problem,
    constraint_from_dict,
    guest_from_dict,
    table_from_dict,
    table_to_dict,
)
from seating.validate import validate_event_input, validate_problem


def table_num(tid: str) -> int:
    digits = tid[1:]
    return int(digits) if tid.startswith("t") and digits.isdigit() else 0


@handle_errors("PUT /events/{eventId}/tables")
def handler(event, context):
    event_id = path_param(event, "eventId")
    repo = get_repo()
    meta = repo.get_event_meta(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    require_token(event, meta)
    rows = parse_json_body(event).get("tables")

    meta, guests_item, constraint_items = repo.get_event_items(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    raw_old = meta["tables"]
    old_ids = {t["id"] for t in raw_old}

    # Same checks as create (labels, capacity, warmth, accessible, 400 seat cap); ids come next.
    _, checked = validate_event_input(meta["name"], rows)
    seen: set[str] = set()
    for i, row in enumerate(rows):
        tid = row.get("id")
        if tid is None:
            continue
        if not isinstance(tid, str) or tid not in old_ids:
            raise ValidationError("INVALID_EVENT", f"tables[{i}].id is not a table of this event")
        if tid in seen:
            raise ValidationError("INVALID_EVENT", f"tables[{i}].id {tid} is listed twice")
        seen.add(tid)
    last = max([int(meta.get("lastTableNum") or 0)] + [table_num(t) for t in old_ids])
    tables = []
    for row, t in zip(rows, checked, strict=True):
        if row.get("id") is None:
            last += 1
            tid = f"t{last:02d}"
        else:
            tid = row["id"]
        tables.append(table_from_dict({**table_to_dict(t), "id": tid}))

    guests = [guest_from_dict(g) for g in to_jsonable(guests_item["guests"])] if guests_item else []
    cons = [constraint_from_dict(constraint_item_to_dict(c)) for c in constraint_items]
    removed = old_ids - {t.id for t in tables}
    by_id = {g.id: g for g in guests}
    pinned = sorted(
        {
            by_id[gid].name if gid in by_id else gid
            for c in cons
            if c.kind == "PIN" and c.table_id in removed
            for gid in c.guest_ids
        }
    )
    if pinned:
        raise ValidationError(
            "CONFLICTING_CONSTRAINTS",
            "A removed table has pinned guests: " + ", ".join(pinned) + ". Unpin them first.",
        )
    if guests:
        validate_problem(Problem(tuple(tables), tuple(guests), tuple(cons)))

    try:
        repo.update_tables(
            event_id,
            [table_to_dict(t) for t in tables],
            last,
            raw_old,
            meta.get("guestCount", 0),
            meta.get("constraintCount", 0),
        )
    except ConditionalCheckFailed as exc:
        raise ApiError(
            409, "CONFLICT", "The hall or guests changed at the same time. Reload and try again."
        ) from exc

    log_event(
        "tables_updated",
        eventId=event_id,
        tables=len(tables),
        added=sum(1 for t in tables if t.id not in old_ids),
        removed=len(removed),
    )
    meta, guests_item, constraint_items = repo.get_event_items(event_id)
    latest = repo.get_latest_solve(event_id)
    return json_response(
        200, {"event": event_view(meta, guests_item, constraint_items, latest, region())}
    )
