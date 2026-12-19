import re

import pytest

from seating.errors import ValidationError
from seating.models import Constraint, Guest, Problem, Table
from seating.validate import (
    MAX_CONSTRAINTS,
    validate_event_input,
    validate_new_constraint,
    validate_problem,
)


def T(i, cap=4, warmth="neutral", accessible=False):
    return Table(f"t{i:02d}", f"T{i}", cap, warmth, accessible)


def G(i, household=None, group=None, tags=()):
    return Guest(f"g{i:03d}", f"Guest {i}", household, group, frozenset(tags))


def C(kind, a, b, cid="c_000000000000"):
    return Constraint(cid, kind, (a, b))


def P(tables, guests, constraints=()):
    return Problem(tuple(tables), tuple(guests), tuple(constraints))


def code_of(fn, *args):
    with pytest.raises(ValidationError) as ei:
        fn(*args)
    return ei.value.code


BASE_TABLES = [T(1, 4, "warm", True), T(2, 4, "neutral"), T(3, 4, "draughty")]


# ---- validate_problem: one test per code ----


def test_ok_problem():
    validate_problem(P(BASE_TABLES, [G(1), G(2)]))


def test_no_tables():
    assert code_of(validate_problem, P([], [G(1)])) == "NO_TABLES"


def test_order_no_tables_and_no_guests():
    assert code_of(validate_problem, P([], [])) == "NO_TABLES"


def test_no_guests():
    assert code_of(validate_problem, P(BASE_TABLES, [])) == "NO_GUESTS"


def test_unknown_guest():
    p = P(BASE_TABLES, [G(1)], [C("APART", "g001", "g999")])
    assert code_of(validate_problem, p) == "UNKNOWN_GUEST"


def test_same_guest():
    p = P(BASE_TABLES, [G(1)], [C("APART", "g001", "g001")])
    assert code_of(validate_problem, p) == "SAME_GUEST"


def test_not_enough_seats():
    p = P([T(1, 2)], [G(1), G(2), G(3)])
    assert code_of(validate_problem, p) == "NOT_ENOUGH_SEATS"


def test_unit_too_large():
    p = P([T(1, 2), T(2, 2)], [G(1, "H"), G(2, "h "), G(3, "H")])
    with pytest.raises(ValidationError) as ei:
        validate_problem(p)
    assert ei.value.code == "UNIT_TOO_LARGE"
    assert "g001" in ei.value.message


def test_conflicting_constraints():
    p = P(BASE_TABLES, [G(1, "H"), G(2, "H")], [C("APART", "g001", "g002")])
    assert code_of(validate_problem, p) == "CONFLICTING_CONSTRAINTS"


def test_not_enough_accessible_seats():
    p = P(
        [T(1, 2, accessible=True), T(2, 4)],
        [G(1, "H", tags=["wheelchair"]), G(2, "H"), G(3, "H")],
    )
    assert code_of(validate_problem, p) == "NOT_ENOUGH_ACCESSIBLE_SEATS"


def test_not_enough_non_draughty_seats():
    p = P([T(1, 2), T(2, 4, "draughty")], [G(1, "H", tags=["elder"]), G(2, "H"), G(3, "H")])
    assert code_of(validate_problem, p) == "NOT_ENOUGH_NON_DRAUGHTY_SEATS"


# ---- validate_event_input ----


def _tbl(label="T1", capacity=10, warmth="warm", accessible=False):
    return {"label": label, "capacity": capacity, "warmth": warmth, "accessible": accessible}


def test_event_input_success():
    name, tables = validate_event_input(
        "  My Wedding ", [_tbl(" T1 "), _tbl("T2", 2, "draughty", True)]
    )
    assert name == "My Wedding"
    assert [t.id for t in tables] == ["t01", "t02"]
    assert [t.label for t in tables] == ["T1", "T2"]
    assert tables[1] == Table("t02", "T2", 2, "draughty", True)


@pytest.mark.parametrize(
    "name,tables",
    [
        ("W", [_tbl(capacity=True)]),
        ("W", [_tbl(capacity=1)]),
        ("W", [_tbl(capacity=21)]),
        ("W", [_tbl(capacity="10")]),
        ("W", [_tbl("T1"), _tbl(" T1")]),
        ("W", [_tbl(warmth="hot")]),
        ("W", [_tbl(accessible="yes")]),
        ("W", [_tbl(label="")]),
        ("W", [_tbl(label="x" * 13)]),
        ("W", [_tbl(f"T{i}", capacity=20) for i in range(20)] + [_tbl("X", capacity=2)]),
        ("W", []),
        ("W", "not a list"),
        ("", [_tbl()]),
        ("   ", [_tbl()]),
        ("x" * 81, [_tbl()]),
        (None, [_tbl()]),
    ],
)
def test_event_input_failures(name, tables):
    assert code_of(validate_event_input, name, tables) == "INVALID_EVENT"


def test_event_input_message_names_index():
    with pytest.raises(ValidationError) as ei:
        validate_event_input("W", [_tbl("A"), _tbl("B", capacity=1)])
    assert "tables[1].capacity" in ei.value.message


def test_event_input_table_count_not_checked():
    _, tables = validate_event_input("W", [_tbl(f"T{i}", capacity=2) for i in range(200)])
    assert len(tables) == 200 and tables[-1].id == "t200"


def test_event_input_total_seats_400_ok():
    _, tables = validate_event_input("W", [_tbl(f"T{i}", capacity=20) for i in range(20)])
    assert sum(t.capacity for t in tables) == 400


def test_event_input_total_seats_401_rejected():
    tables = [_tbl(f"T{i}", capacity=20) for i in range(19)] + [
        _tbl("A", capacity=19),
        _tbl("B", capacity=2),
    ]
    assert sum(t["capacity"] for t in tables) == 401
    with pytest.raises(ValidationError) as ei:
        validate_event_input("W", tables)
    assert ei.value.code == "INVALID_EVENT"
    assert "total seats" in ei.value.message and "400" in ei.value.message


# ---- validate_new_constraint ----

GUESTS = [G(1, "H"), G(2, "H"), G(3), G(4)]
BASE = P(BASE_TABLES, GUESTS)


@pytest.mark.parametrize(
    "kind,ids",
    [
        ("NEAR", ["g003", "g004"]),
        ("APART", ["g003"]),
        ("APART", ["g003", "g004", "g001"]),
        ("APART", ("g003", "g004")),
        ("APART", ["g003", 4]),
        ("APART", None),
    ],
)
def test_new_constraint_invalid(kind, ids):
    assert code_of(validate_new_constraint, BASE, kind, ids) == "INVALID_CONSTRAINT"


def test_new_constraint_too_many():
    cons = [C("APART", "g003", "g004", f"c_{i:012x}") for i in range(MAX_CONSTRAINTS)]
    p = P(BASE_TABLES, GUESTS, cons)
    assert code_of(validate_new_constraint, p, "APART", ["g001", "g001"]) == "TOO_MANY_CONSTRAINTS"


def test_new_constraint_same_guest():
    assert code_of(validate_new_constraint, BASE, "APART", ["g003", "g003"]) == "SAME_GUEST"


def test_new_constraint_unknown_guest():
    assert code_of(validate_new_constraint, BASE, "APART", ["g003", "g099"]) == "UNKNOWN_GUEST"


def test_new_constraint_duplicate_reverse_order():
    p = P(BASE_TABLES, GUESTS, [C("APART", "g003", "g004")])
    assert code_of(validate_new_constraint, p, "APART", ["g004", "g003"]) == "DUPLICATE_CONSTRAINT"
    # A different kind over the same pair is not a duplicate (but conflicts).
    assert (
        code_of(validate_new_constraint, p, "TOGETHER", ["g004", "g003"])
        == "CONFLICTING_CONSTRAINTS"
    )


def test_new_constraint_apart_inside_household():
    code = code_of(validate_new_constraint, BASE, "APART", ["g002", "g001"])
    assert code == "CONFLICTING_CONSTRAINTS"


def test_new_constraint_together_over_apart():
    p = P(BASE_TABLES, GUESTS, [C("APART", "g001", "g003")])
    code = code_of(validate_new_constraint, p, "TOGETHER", ["g003", "g002"])
    assert code == "CONFLICTING_CONSTRAINTS"


def test_new_constraint_success():
    c = validate_new_constraint(BASE, "TOGETHER", ["g004", "g003"])
    assert re.fullmatch(r"^c_[0-9a-f]{12}$", c.id)
    assert c.kind == "TOGETHER"
    assert c.guest_ids == ("g003", "g004")
