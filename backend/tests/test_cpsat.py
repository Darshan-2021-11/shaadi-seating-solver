"""CP-SAT re-seat (Chaos Cap) and the full-solve fallback. Pure, no AWS."""

import pytest

from seating import cpsat
from seating.cpsat import fallback_solve, reseat
from seating.models import Constraint, Guest, Problem, Table
from seating.scoring import evaluate


def G(gid, household=None, group=None, tags=()):
    return Guest(gid, gid, household, group, frozenset(tags))


def tight():
    """Two 5-seat tables, three singles each. A late household of 3 needs 3 free seats at one
    table, so exactly 1 existing guest must change tables (2 free seats on each side)."""
    tables = (Table("t1", "T1", 5, "neutral", True), Table("t2", "T2", 5, "neutral", True))
    old = [G(f"g{i}") for i in range(1, 7)]
    new = [G(f"g{i}", household="Late") for i in range(7, 10)]
    previous = {"g1": "t1", "g2": "t1", "g3": "t1", "g4": "t2", "g5": "t2", "g6": "t2"}
    return Problem(tables, tuple(old + new), ()), previous


def test_cap_zero_infeasible_with_proof_and_suggestion():
    p, prev = tight()
    r = reseat(p, prev, 0, time_limit=5)
    assert r.status == "INFEASIBLE"
    assert r.assignment is None
    assert r.unlimited_feasible is True
    assert r.suggested_cap == 10  # smallest option that covers the 1 move needed


def test_cap_respected_and_minimal_moves():
    p, prev = tight()
    r = reseat(p, prev, 10, time_limit=5)
    assert r.status == "OPTIMAL"
    assert r.moved == 1  # fewer moves always wins over score
    assert r.added == 3
    assert evaluate(p, r.assignment, prev).hard_violations == 0
    assert len({r.assignment[g] for g in ("g7", "g8", "g9")}) == 1


def test_unlimited_is_none():
    p, prev = tight()
    r = reseat(p, prev, None, time_limit=5)
    assert r.status == "OPTIMAL" and r.moved == 1


def test_new_guests_never_count_against_cap():
    tables = (Table("t1", "T1", 10, "neutral", True), Table("t2", "T2", 10, "neutral", True))
    old = [G("g1"), G("g2")]
    new = [G(f"g{i}") for i in range(3, 9)]
    p = Problem(tables, tuple(old + new), ())
    r = reseat(p, {"g1": "t1", "g2": "t2"}, 0, time_limit=5)
    assert r.status == "OPTIMAL"
    assert r.moved == 0 and r.added == 6
    assert r.assignment["g1"] == "t1" and r.assignment["g2"] == "t2"


def test_pins_kept():
    p, prev = tight()
    pinned = Problem(p.tables, p.guests, (Constraint("c_pin", "PIN", ("g1",), "t1"),))
    r = reseat(pinned, prev, None, time_limit=5)
    assert r.status == "OPTIMAL"
    assert r.assignment["g1"] == "t1"
    assert evaluate(pinned, r.assignment, prev).hard_violations == 0


def test_apart_kept():
    p, prev = tight()
    rules = (Constraint("c_a", "APART", ("g1", "g2"), None),)
    # g1 and g2 share t1 in `prev`; they must be split even at cap 1 only if one moves.
    r = reseat(Problem(p.tables, p.guests, rules), prev, None, time_limit=5)
    assert r.status == "OPTIMAL"
    assert r.assignment["g1"] != r.assignment["g2"]
    assert r.moved >= 1


def test_households_stay_together_and_elders_not_draughty():
    tables = (
        Table("t1", "T1", 4, "draughty", True),
        Table("t2", "T2", 4, "warm", True),
    )
    guests = (
        G("g1", household="H", tags=("elder",)),
        G("g2", household="H"),
        G("g3"),
    )
    r = reseat(Problem(tables, guests, ()), {}, None, time_limit=5)
    assert r.status == "OPTIMAL"
    assert r.assignment["g1"] == r.assignment["g2"] == "t2"
    assert evaluate(Problem(tables, guests, ()), r.assignment).hard_violations == 0


def test_impossible_even_unlimited():
    tables = (Table("t1", "T1", 4, "neutral", False), Table("t2", "T2", 4, "neutral", False))
    guests = (G("g1", tags=("wheelchair",)), G("g2"))
    r = reseat(Problem(tables, guests, ()), {"g2": "t1"}, 50, time_limit=5)
    assert r.status == "INFEASIBLE"
    assert r.reason  # a wheelchair user with no accessible table is caught structurally
    r2 = reseat(Problem(tables, guests, ()), {"g2": "t1"}, None, time_limit=5)
    assert r2.status == "INFEASIBLE" and r2.unlimited_feasible is False


def test_infeasible_by_capacity_unlimited_has_no_suggestion():
    tables = (Table("t1", "T1", 2, "neutral", True),)
    guests = (G("g1"), G("g2"), G("g3"))
    r = reseat(Problem(tables, guests, ()), {"g1": "t1", "g2": "t1"}, 10, time_limit=5)
    assert r.status == "INFEASIBLE"
    assert r.unlimited_feasible is False and r.suggested_cap is None


def test_rejects_bad_cap():
    p, prev = tight()
    with pytest.raises(ValueError):
        reseat(p, prev, -1)


def test_cap_options():
    assert cpsat.CAP_OPTIONS == (0, 10, 20, 50, None)


# Full-solve fallback


def test_fallback_fixes_a_plan_that_breaks_a_rule():
    p, _ = tight()
    # Everyone at t1: over capacity, so the "annealing" hint is invalid. A valid plan exists.
    hint = {g.id: "t1" for g in p.guests}
    assert evaluate(p, hint).hard_violations > 0
    r = fallback_solve(p, hint, None, time_limit=5)
    assert r.status in ("OPTIMAL", "FEASIBLE")
    assert evaluate(p, r.assignment).hard_violations == 0


def test_fallback_proves_impossible():
    tables = (Table("t1", "T1", 4, "neutral", False),)
    guests = (G("g1", tags=("wheelchair",)), G("g2", tags=("wheelchair",)))
    r = fallback_solve(Problem(tables, guests, ()), {"g1": "t1", "g2": "t1"}, None, time_limit=5)
    assert r.status == "INFEASIBLE" and r.assignment is None
