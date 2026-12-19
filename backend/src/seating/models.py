"""Domain types and JSON dict converters (ARCHITECTURE.md §4.1). Converters do not validate."""

from dataclasses import dataclass

WARMTH = ("warm", "neutral", "draughty")
TAGS = ("elder", "wheelchair")
KINDS = ("APART", "TOGETHER")


@dataclass(frozen=True)
class Table:
    id: str  # "t01".."t60", assigned by the server in input order
    label: str  # 1-12 chars, unique per event
    capacity: int  # 2..20 seats
    warmth: str  # one of WARMTH
    accessible: bool  # has wheelchair space


@dataclass(frozen=True)
class Guest:
    id: str  # "g001".."g400", in CSV data-row order
    name: str  # 1..60 chars after trim
    household: str | None  # same household = must sit together
    group: str | None  # soft affinity
    tags: frozenset[str]  # subset of TAGS


@dataclass(frozen=True)
class Constraint:
    id: str  # "c_" + 12 lowercase hex chars
    kind: str  # "APART" or "TOGETHER"
    guest_ids: tuple[str, str]  # two different guest ids, sorted ascending


@dataclass(frozen=True)
class Problem:
    tables: tuple[Table, ...]
    guests: tuple[Guest, ...]
    constraints: tuple[Constraint, ...]


Assignment = dict[str, str]  # guest id -> table id


def table_from_dict(d: dict) -> Table:
    return Table(
        id=d["id"],
        label=d["label"],
        capacity=d["capacity"],
        warmth=d["warmth"],
        accessible=d["accessible"],
    )


def table_to_dict(t: Table) -> dict:
    return {
        "id": t.id,
        "label": t.label,
        "capacity": t.capacity,
        "warmth": t.warmth,
        "accessible": t.accessible,
    }


def guest_from_dict(d: dict) -> Guest:
    return Guest(
        id=d["id"],
        name=d["name"],
        household=d.get("household"),
        group=d.get("group"),
        tags=frozenset(d.get("tags") or ()),
    )


def guest_to_dict(g: Guest) -> dict:
    return {
        "id": g.id,
        "name": g.name,
        "household": g.household,
        "group": g.group,
        "tags": sorted(g.tags),
    }


def constraint_from_dict(d: dict) -> Constraint:
    a, b = d["guestIds"]
    return Constraint(id=d["id"], kind=d["kind"], guest_ids=(a, b))


def constraint_to_dict(c: Constraint) -> dict:
    return {"id": c.id, "kind": c.kind, "guestIds": sorted(c.guest_ids)}


def problem_from_dicts(tables: list[dict], guests: list[dict], constraints: list[dict]) -> Problem:
    return Problem(
        tables=tuple(table_from_dict(t) for t in tables),
        guests=tuple(guest_from_dict(g) for g in guests),
        constraints=tuple(constraint_from_dict(c) for c in constraints),
    )
