"""Input and problem validation (ARCHITECTURE.md §4.7)."""

import secrets
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta

from seating.errors import ValidationError
from seating.models import KINDS, PAIR_KINDS, WARMTH, Constraint, Problem, Table
from seating.scoring import Unit, build_units

MAX_TOTAL_SEATS = 400
MIN_CAPACITY = 2
MAX_CAPACITY = 20
MAX_CONSTRAINTS = 100
MAX_EVENT_NAME = 80
MAX_LABEL = 12


def _is_int(x: object) -> bool:
    if isinstance(x, bool):
        return False
    return isinstance(x, int)


def _event_error(message: str) -> ValidationError:
    return ValidationError("INVALID_EVENT", message)


def validate_event_input(name, tables) -> tuple[str, list[Table]]:
    if not isinstance(name, str):
        raise _event_error("name must be a string")
    clean_name = name.strip()
    if not 1 <= len(clean_name) <= MAX_EVENT_NAME:
        raise _event_error(f"name must be 1-{MAX_EVENT_NAME} characters")
    if not isinstance(tables, list):
        raise _event_error("tables must be a list")
    if not tables:
        raise _event_error("tables must contain at least 1 table")
    out: list[Table] = []
    seen_labels: set[str] = set()
    for i, d in enumerate(tables):
        if not isinstance(d, dict):
            raise _event_error(f"tables[{i}] must be an object")
        label = d.get("label")
        if not isinstance(label, str):
            raise _event_error(f"tables[{i}].label must be a string")
        label = label.strip()
        if not 1 <= len(label) <= MAX_LABEL:
            raise _event_error(f"tables[{i}].label must be 1-{MAX_LABEL} characters")
        if label in seen_labels:
            raise _event_error(f"tables[{i}].label '{label}' is a duplicate")
        seen_labels.add(label)
        capacity = d.get("capacity")
        if not _is_int(capacity) or not MIN_CAPACITY <= capacity <= MAX_CAPACITY:
            raise _event_error(
                f"tables[{i}].capacity must be an integer {MIN_CAPACITY}-{MAX_CAPACITY}"
            )
        warmth = d.get("warmth")
        if warmth not in WARMTH:
            raise _event_error(f"tables[{i}].warmth must be one of {', '.join(WARMTH)}")
        accessible = d.get("accessible")
        if not isinstance(accessible, bool):
            raise _event_error(f"tables[{i}].accessible must be true or false")
        out.append(
            Table(
                id=f"t{i + 1:02d}",
                label=label,
                capacity=capacity,
                warmth=warmth,
                accessible=accessible,
            )
        )
    total_seats = sum(t.capacity for t in out)
    if total_seats > MAX_TOTAL_SEATS:
        raise _event_error(
            f"total seats must be at most {MAX_TOTAL_SEATS} (got {total_seats})"
        )
    return clean_name, out


def validate_problem(problem: Problem) -> None:
    if not problem.tables:
        raise ValidationError("NO_TABLES", "The event has no tables")
    if not problem.guests:
        raise ValidationError("NO_GUESTS", "The event has no guests")
    guest_ids = {g.id for g in problem.guests}
    for c in problem.constraints:
        for gid in c.guest_ids:
            if gid not in guest_ids:
                raise ValidationError(
                    "UNKNOWN_GUEST", f"Constraint {c.id} names unknown guest {gid}"
                )
    for c in problem.constraints:
        if c.kind in PAIR_KINDS and c.guest_ids[0] == c.guest_ids[1]:
            raise ValidationError(
                "SAME_GUEST", f"Constraint {c.id} names guest {c.guest_ids[0]} twice"
            )
    seats = sum(t.capacity for t in problem.tables)
    if len(problem.guests) > seats:
        raise ValidationError(
            "NOT_ENOUGH_SEATS", f"{len(problem.guests)} guests but only {seats} seats"
        )
    units = build_units(problem)
    largest = max(t.capacity for t in problem.tables)
    for u in units:
        if u.size > largest:
            raise ValidationError(
                "UNIT_TOO_LARGE",
                f"The group with guest {u.id} has {u.size} guests, "
                f"but the largest table has {largest} seats",
            )
    unit_of = {gid: u.id for u in units for gid in u.guest_ids}
    for c in problem.constraints:
        if c.kind != "APART":
            continue
        a, b = c.guest_ids
        if unit_of[a] == unit_of[b]:
            raise ValidationError(
                "CONFLICTING_CONSTRAINTS",
                f"{a} and {b} must sit apart but are in the same household or keep-together group",
            )
    accessible_seats = sum(t.capacity for t in problem.tables if t.accessible)
    need_accessible = sum(u.size for u in units if u.needs_accessible)
    if need_accessible > accessible_seats:
        raise ValidationError(
            "NOT_ENOUGH_ACCESSIBLE_SEATS",
            f"{need_accessible} guests need wheelchair-space tables, "
            f"which have {accessible_seats} seats",
        )
    warm_seats = sum(t.capacity for t in problem.tables if t.warmth != "draughty")
    need_warm = sum(u.size for u in units if u.has_elder)
    if need_warm > warm_seats:
        raise ValidationError(
            "NOT_ENOUGH_NON_DRAUGHTY_SEATS",
            f"{need_warm} guests sit with elders, but non-draughty tables have {warm_seats} seats",
        )
    _check_pins(problem, units, unit_of)


def _check_pins(problem: Problem, units: list[Unit], unit_of: dict[str, str]) -> None:
    """R2 F2 pin rules, in the contract's order. INVALID_CONSTRAINT for a pin that can never
    hold on its own; CONFLICTING_CONSTRAINTS when two rules contradict each other."""
    pins = [c for c in problem.constraints if c.kind == "PIN"]
    if not pins:
        return
    tables = {t.id: t for t in problem.tables}
    unit_by_id = {u.id: u for u in units}
    for c in pins:
        if c.table_id not in tables:
            raise ValidationError(
                "INVALID_CONSTRAINT", f"Pin {c.id} names unknown table {c.table_id}"
            )
    # unit id -> distinct pinned table ids, in pin order
    unit_tables: dict[str, list[str]] = {}
    for c in pins:
        lst = unit_tables.setdefault(unit_of[c.guest_ids[0]], [])
        if c.table_id not in lst:
            lst.append(c.table_id)
    for t in problem.tables:
        pinned = [uid for uid, tids in sorted(unit_tables.items()) if t.id in tids]
        size = sum(unit_by_id[uid].size for uid in pinned)
        if size > t.capacity:
            raise ValidationError(
                "INVALID_CONSTRAINT",
                f"Pinned households need {size} seats at {t.label}, which has {t.capacity}",
            )
    for c in pins:
        u = unit_by_id[unit_of[c.guest_ids[0]]]
        t = tables[c.table_id]
        if u.needs_accessible and not t.accessible:
            raise ValidationError(
                "INVALID_CONSTRAINT",
                f"{c.guest_ids[0]} sits with a wheelchair user, "
                f"and {t.label} has no wheelchair space",
            )
        if u.has_elder and t.warmth == "draughty":
            raise ValidationError(
                "INVALID_CONSTRAINT",
                f"{c.guest_ids[0]} sits with an elder, and {t.label} is draughty",
            )
    for uid, tids in sorted(unit_tables.items()):
        if len(tids) > 1:
            raise ValidationError(
                "CONFLICTING_CONSTRAINTS",
                f"The household of {uid} is pinned to more than one table",
            )
    for c in problem.constraints:
        if c.kind != "APART":
            continue
        a, b = c.guest_ids
        ta, tb = unit_tables.get(unit_of[a]), unit_tables.get(unit_of[b])
        if ta and tb and ta[0] == tb[0]:
            raise ValidationError(
                "CONFLICTING_CONSTRAINTS",
                f"{a} and {b} must sit apart but are pinned to the same table",
            )


def _validate_new_pin(problem: Problem, guest_ids, table_id) -> Constraint:
    if (
        not isinstance(guest_ids, list)
        or len(guest_ids) != 1
        or not isinstance(guest_ids[0], str)
        or not isinstance(table_id, str)
        or not table_id
    ):
        raise ValidationError(
            "INVALID_CONSTRAINT", "PIN needs exactly 1 guest id and a tableId"
        )
    if len(problem.constraints) >= MAX_CONSTRAINTS:
        raise ValidationError(
            "TOO_MANY_CONSTRAINTS", f"An event can have at most {MAX_CONSTRAINTS} rules"
        )
    gid = guest_ids[0]
    if gid not in {g.id for g in problem.guests}:
        raise ValidationError("UNKNOWN_GUEST", f"Unknown guest {gid}")
    if table_id not in {t.id for t in problem.tables}:
        raise ValidationError("INVALID_CONSTRAINT", f"Unknown table {table_id}")
    for c in problem.constraints:
        if c.kind == "PIN" and c.guest_ids == (gid,) and c.table_id == table_id:
            raise ValidationError(
                "DUPLICATE_CONSTRAINT", f"{gid} is already pinned to {table_id}"
            )
    new = Constraint(
        id="c_" + secrets.token_hex(6), kind="PIN", guest_ids=(gid,), table_id=table_id
    )
    validate_problem(replace(problem, constraints=problem.constraints + (new,)))
    return new


def validate_new_constraint(problem: Problem, kind, guest_ids, table_id=None) -> Constraint:
    if kind == "PIN":
        return _validate_new_pin(problem, guest_ids, table_id)
    if (
        kind not in KINDS
        or not isinstance(guest_ids, list)
        or len(guest_ids) != 2
        or not all(isinstance(g, str) for g in guest_ids)
    ):
        raise ValidationError(
            "INVALID_CONSTRAINT",
            "kind must be APART or TOGETHER with exactly 2 guest ids, or PIN with 1",
        )
    if len(problem.constraints) >= MAX_CONSTRAINTS:
        raise ValidationError(
            "TOO_MANY_CONSTRAINTS", f"An event can have at most {MAX_CONSTRAINTS} rules"
        )
    a, b = sorted(guest_ids)
    if a == b:
        raise ValidationError("SAME_GUEST", f"A rule cannot name guest {a} twice")
    known = {g.id for g in problem.guests}
    for gid in (a, b):
        if gid not in known:
            raise ValidationError("UNKNOWN_GUEST", f"Unknown guest {gid}")
    for c in problem.constraints:
        if c.kind == kind and set(c.guest_ids) == {a, b}:
            raise ValidationError(
                "DUPLICATE_CONSTRAINT", f"A {kind} rule for {a} and {b} already exists"
            )
    new = Constraint(id="c_" + secrets.token_hex(6), kind=kind, guest_ids=(a, b))
    validate_problem(replace(problem, constraints=problem.constraints + (new,)))
    return new


MAX_END_DAYS = 365


def validate_end_date(value, today=None):
    """Optional event end date 'YYYY-MM-DD': today or later (UTC), at most 365 days ahead.
    Returns a date, or None when value is None."""
    if value is None:
        return None
    if not isinstance(value, str) or len(value) != 10:
        raise _event_error("endDate must be a date like 2026-12-31")
    try:
        parsed = date.fromisoformat(value)
    except ValueError:
        raise _event_error("endDate must be a date like 2026-12-31") from None
    now = today or datetime.now(UTC).date()
    if parsed < now:
        raise _event_error("endDate must be today or later")
    if parsed > now + timedelta(days=MAX_END_DAYS):
        raise _event_error(f"endDate must be at most {MAX_END_DAYS} days ahead")
    return parsed
