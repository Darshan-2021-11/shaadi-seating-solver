import json
import random
from dataclasses import replace
from pathlib import Path

import pytest

from seating.csv_import import parse_guests_csv
from seating.models import Constraint, Guest, Problem, Table
from seating.scoring import (
    Unit,
    apart_partners,
    assignment_to_tables,
    build_units,
    evaluate,
    table_objective,
    with_groupmate_pct,
)
from seating.validate import validate_event_input, validate_new_constraint

FIXTURES = Path(__file__).resolve().parents[2] / "demo" / "fixtures"


def G(gid, group=None, tags=(), household=None):
    return Guest(gid, gid, household, group, frozenset(tags))


def worked_problem() -> Problem:
    tables = (
        Table("t01", "T1", 4, "warm", False),
        Table("t02", "T2", 4, "draughty", True),
    )
    guests = (
        G("g001", "X", ["elder"]),
        G("g002", "X"),
        G("g003", "Y", ["wheelchair"]),
        G("g004", "X"),
    )
    return Problem(tables, guests, ())


def test_worked_example_good():
    p = worked_problem()
    a = {"g001": "t01", "g002": "t01", "g004": "t01", "g003": "t02"}
    e = evaluate(p, a)
    assert e.score == 10
    assert e.hard_violations == 0
    assert e.violations == []
    by_id = {g.id: g for g in p.guests}
    assert table_objective(p.tables[0], [by_id[i] for i in ("g001", "g002", "g004")], {}) == (
        11,
        0,
    )
    assert table_objective(p.tables[1], [by_id["g003"]], {}) == (-1, 0)
    assert e.metrics["eldersAtWarm"] == 1
    assert e.metrics["eldersTotal"] == 1
    assert e.metrics["withGroupmatePct"] == 75
    assert e.metrics["tablesUsed"] == 2
    assert e.metrics["guestsSeated"] == 4


def test_worked_example_bad():
    p = worked_problem()
    a = {"g001": "t01", "g003": "t01", "g002": "t02", "g004": "t02"}
    e = evaluate(p, a)
    assert e.score == 6
    assert e.hard_violations == 1
    assert e.violations == [
        {
            "code": "NOT_ACCESSIBLE",
            "tableId": "t01",
            "guestIds": ["g003"],
            "message": "Wheelchair user g003 is at T1, which has no wheelchair space",
        }
    ]
    assert e.metrics["withGroupmatePct"] == 50


def test_household_join_case_insensitive_trimmed():
    p = Problem(
        (Table("t01", "T1", 10, "neutral", False),),
        (
            G("g001", household="Sharma "),
            G("g002", household="sharma", tags=["elder"]),
            G("g003", household="  "),
            G("g004", tags=["wheelchair"]),
        ),
        (),
    )
    units = build_units(p)
    assert units == [
        Unit("g001", ("g001", "g002"), 2, True, False),
        Unit("g003", ("g003",), 1, False, False),
        Unit("g004", ("g004",), 1, False, True),
    ]


def test_together_joins_units():
    p = Problem(
        (Table("t01", "T1", 10, "neutral", False),),
        (G("g001", household="A"), G("g002"), G("g003", household="a"), G("g004")),
        (Constraint("c_1", "TOGETHER", ("g002", "g003")),),
    )
    units = build_units(p)
    assert [u.guest_ids for u in units] == [("g001", "g002", "g003"), ("g004",)]


def test_apart_partners():
    p = Problem(
        (),
        (G("g001"), G("g002"), G("g003")),
        (
            Constraint("c_1", "APART", ("g001", "g002")),
            Constraint("c_2", "APART", ("g001", "g003")),
            Constraint("c_3", "TOGETHER", ("g002", "g003")),
        ),
    )
    assert apart_partners(p) == {
        "g001": frozenset({"g002", "g003"}),
        "g002": frozenset({"g001"}),
        "g003": frozenset({"g001"}),
    }


def fixture_problem() -> Problem:
    hall = json.loads((FIXTURES / "hall-demo.json").read_text(encoding="utf-8"))
    _, tables = validate_event_input(hall["name"], hall["tables"])
    guests = parse_guests_csv((FIXTURES / "sharma-verma-wedding.csv").read_text(encoding="utf-8"))
    p = Problem(tuple(tables), tuple(guests), ())
    ids = {g.name: g.id for g in guests}
    for kind, a, b in (
        ("APART", "Ramesh Mama", "Suresh Mama"),
        ("TOGETHER", "Pinky Sharma", "Riya Verma"),
    ):
        c = validate_new_constraint(p, kind, [ids[a], ids[b]])
        p = replace(p, constraints=p.constraints + (c,))
    return p


def violation_points(problem: Problem, assignment, v: dict) -> int:
    if v["code"] == "OVER_CAPACITY":
        table = next(t for t in problem.tables if t.id == v["tableId"])
        return len(v["guestIds"]) - table.capacity
    if v["code"] == "TOGETHER_SPLIT":
        return len({assignment[g] for g in v["guestIds"]}) - 1
    return 1


def test_invariants_on_random_fixture_assignment():
    p = fixture_problem()
    rng = random.Random(0)
    table_ids = [t.id for t in p.tables]
    a = {g.id: rng.choice(table_ids) for g in p.guests}
    e = evaluate(p, a)
    by_id = {g.id: g for g in p.guests}
    partners = apart_partners(p)
    seating = assignment_to_tables(p, a)
    per_table = [table_objective(t, [by_id[i] for i in seating[t.id]], partners) for t in p.tables]
    splits = sum(violation_points(p, a, v) for v in e.violations if v["code"] == "TOGETHER_SPLIT")
    assert splits > 0
    assert e.score == sum(s for s, _ in per_table)
    assert e.hard_violations == sum(h for _, h in per_table) + splits
    assert sum(violation_points(p, a, v) for v in e.violations) == e.hard_violations


def test_assignment_to_tables():
    p = worked_problem()
    a = {"g004": "t01", "g001": "t01", "g002": "t01", "g003": "t01"}
    assert assignment_to_tables(p, a) == {"t01": ["g001", "g002", "g003", "g004"], "t02": []}


def _hard_problem() -> Problem:
    tables = (
        Table("t01", "T1", 2, "draughty", False),
        Table("t02", "T2", 4, "neutral", True),
    )
    guests = (
        G("g001", tags=["elder", "wheelchair"]),
        G("g002", household="H"),
        G("g003", household="h"),
        G("g004"),
        G("g005"),
        G("g006", tags=["elder"]),
    )
    cons = (
        Constraint("c_1", "APART", ("g004", "g005")),
        Constraint("c_2", "APART", ("g001", "g006")),
        Constraint("c_3", "TOGETHER", ("g004", "g006")),
    )
    return Problem(tables, guests, cons)


def test_each_hard_code_counted():
    p = _hard_problem()
    # t01 holds 3 guests in 2 seats (1 over); household g002/g003 split; g004+g005 apart broken;
    # g001 wheelchair at non-accessible t01; elders g001, g006 at draughty t01.
    a = {
        "g001": "t01",
        "g002": "t01",
        "g003": "t02",
        "g004": "t02",
        "g005": "t02",
        "g006": "t01",
    }
    e = evaluate(p, a)
    counts: dict[str, int] = {}
    for v in e.violations:
        counts[v["code"]] = counts.get(v["code"], 0) + violation_points(p, a, v)
    # Units: {g002,g003} split over 2 tables -> 1; {g004,g006} split -> 1.
    # APART: g004/g005 both at t02 -> 1; g001/g006 both at t01 -> 1.
    assert counts == {
        "OVER_CAPACITY": 1,
        "TOGETHER_SPLIT": 2,
        "APART_BROKEN": 2,
        "NOT_ACCESSIBLE": 1,
        "ELDER_IN_DRAUGHT": 2,
    }
    assert e.hard_violations == 8
    over = [v for v in e.violations if v["code"] == "OVER_CAPACITY"]
    assert over == [
        {
            "code": "OVER_CAPACITY",
            "tableId": "t01",
            "guestIds": ["g001", "g002", "g006"],
            "message": "T1 has 3 guests for 2 seats",
        }
    ]


def test_over_capacity_two_over_counts_two():
    p = Problem(
        (Table("t01", "T1", 2, "neutral", False), Table("t02", "T2", 2, "neutral", False)),
        tuple(G(f"g00{i}") for i in range(1, 5)),
        (),
    )
    e = evaluate(p, {g.id: "t01" for g in p.guests})
    assert e.hard_violations == 2
    [v] = e.violations
    assert v["code"] == "OVER_CAPACITY"
    assert violation_points(p, {}, v) == 2
    assert e.metrics["tablesUsed"] == 1


def test_split_message_and_apart_message():
    p = _hard_problem()
    a = {"g001": "t02", "g002": "t02", "g003": "t01", "g004": "t02", "g005": "t02", "g006": "t02"}
    e = evaluate(p, a)
    split = [v for v in e.violations if v["code"] == "TOGETHER_SPLIT"]
    assert split == [
        {
            "code": "TOGETHER_SPLIT",
            "tableId": None,
            "guestIds": ["g002", "g003"],
            "message": "A household or keep-together rule is split across 2 tables",
        }
    ]
    apart = [v["message"] for v in e.violations if v["code"] == "APART_BROKEN"]
    assert apart == ["g004 and g005 must sit apart", "g001 and g006 must sit apart"]


def test_apart_together_metrics():
    p = _hard_problem()
    a = {"g001": "t02", "g002": "t02", "g003": "t02", "g004": "t02", "g005": "t01", "g006": "t01"}
    m = evaluate(p, a).metrics
    assert (m["apartSatisfied"], m["apartTotal"]) == (2, 2)
    assert (m["togetherSatisfied"], m["togetherTotal"]) == (0, 1)
    a.update({"g001": "t01", "g005": "t02", "g006": "t02"})
    m = evaluate(p, a).metrics
    assert (m["apartSatisfied"], m["apartTotal"]) == (1, 2)
    assert (m["togetherSatisfied"], m["togetherTotal"]) == (1, 1)


def test_with_groupmate_pct_half_up():
    # a counts guests, so a real seating always has a >= 2 or a == 0; test a=1 on the formula.
    assert with_groupmate_pct(1, 8) == 13  # 12.5 rounds half-up
    assert with_groupmate_pct(0, 0) == 100
    tables = tuple(Table(f"t{i:02d}", f"T{i}", 10, "neutral", False) for i in range(1, 9))
    guests = tuple(G(f"g{i:03d}", f"G{i}") for i in range(1, 9))
    p = Problem(tables, guests, ())
    e = evaluate(p, {g.id: f"t{i:02d}" for i, g in enumerate(guests, 1)})
    assert e.metrics["withGroupmatePct"] == 0
    # a=2, b=8 from real data: two guests of group G1 together -> 25.
    guests2 = (G("g001", "G1"), G("g002", "G1")) + guests[2:]
    p2 = Problem(tables, guests2, ())
    a2 = {g.id: f"t{i:02d}" for i, g in enumerate(guests2, 1)}
    a2["g002"] = "t01"
    assert evaluate(p2, a2).metrics["withGroupmatePct"] == 25
    # a=1, b=3 -> (200+3)//6 == 33; a=2, b=3 -> 67 (half-up of 66.67).
    p3 = Problem(tables[:3], (G("g001", "A"), G("g002", "A"), G("g003", "B")), ())
    assert (
        evaluate(p3, {"g001": "t01", "g002": "t01", "g003": "t02"}).metrics["withGroupmatePct"]
        == 67
    )
    # No grouped guests -> 100.
    p4 = Problem(tables[:1], (G("g001"),), ())
    assert evaluate(p4, {"g001": "t01"}).metrics["withGroupmatePct"] == 100


def test_evaluate_raises_for_unassigned_guest():
    p = worked_problem()
    with pytest.raises(ValueError):
        evaluate(p, {"g001": "t01", "g002": "t01", "g003": "t02"})


def test_evaluate_raises_for_unknown_table():
    p = worked_problem()
    with pytest.raises(ValueError):
        evaluate(p, {"g001": "t01", "g002": "t01", "g003": "t02", "g004": "t99"})
