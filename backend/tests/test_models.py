from seating.errors import ValidationError
from seating.models import (
    Constraint,
    Guest,
    Table,
    constraint_from_dict,
    constraint_to_dict,
    guest_from_dict,
    guest_to_dict,
    problem_from_dicts,
    table_from_dict,
    table_to_dict,
)


def test_validation_error_str():
    e = ValidationError("NO_TABLES", "none")
    assert e.code == "NO_TABLES"
    assert e.message == "none"
    assert str(e) == "NO_TABLES: none"


def test_table_round_trip():
    d = {"id": "t01", "label": "T1", "capacity": 10, "warmth": "warm", "accessible": True}
    t = table_from_dict(d)
    assert t == Table("t01", "T1", 10, "warm", True)
    assert table_to_dict(t) == d
    assert list(table_to_dict(t)) == ["id", "label", "capacity", "warmth", "accessible"]


def test_guest_round_trip_tags_sorted_frozenset():
    d = {
        "id": "g001",
        "name": "A",
        "household": None,
        "group": "X",
        "tags": ["wheelchair", "elder"],
    }
    g = guest_from_dict(d)
    assert g.tags == frozenset({"elder", "wheelchair"})
    assert isinstance(g.tags, frozenset)
    out = guest_to_dict(g)
    assert out == {**d, "tags": ["elder", "wheelchair"]}
    assert guest_from_dict(out) == g
    assert guest_to_dict(Guest("g002", "B", "H", None, frozenset()))["tags"] == []


def test_constraint_round_trip_sorted():
    c = constraint_from_dict(
        {"id": "c_0123456789ab", "kind": "APART", "guestIds": ["g001", "g002"]}
    )
    assert c == Constraint("c_0123456789ab", "APART", ("g001", "g002"))
    assert constraint_to_dict(c) == {
        "id": "c_0123456789ab",
        "kind": "APART",
        "guestIds": ["g001", "g002"],
    }
    rev = Constraint("c_x", "TOGETHER", ("g009", "g003"))
    assert constraint_to_dict(rev)["guestIds"] == ["g003", "g009"]


def test_problem_from_dicts():
    p = problem_from_dicts(
        [{"id": "t01", "label": "T1", "capacity": 4, "warmth": "neutral", "accessible": False}],
        [{"id": "g001", "name": "A", "household": None, "group": None, "tags": []}],
        [],
    )
    assert isinstance(p.tables, tuple) and isinstance(p.guests, tuple)
    assert p.constraints == ()
