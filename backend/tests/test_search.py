import importlib.util
import json
import os
import random
import subprocess
import sys
from collections import Counter
from pathlib import Path

import pytest

from seating.models import Constraint, Guest, Problem, Table
from seating.scoring import HARD_PENALTY, build_units, evaluate
from seating.search import (
    DEFAULT_ITERATIONS,
    greedy_initial,
    pick_best,
    solution_to_candidate,
    solve,
)
from seating.validate import validate_problem

ROOT = Path(__file__).resolve().parents[2]
CSV_PATH = ROOT / "demo" / "fixtures" / "sharma-verma-wedding.csv"
HALL_PATH = ROOT / "demo" / "fixtures" / "hall-demo.json"
CANDIDATE_KEYS = {
    "seed",
    "score",
    "hardViolations",
    "violations",
    "assignment",
    "metrics",
    "elapsedMs",
}


def G(gid, group=None, tags=(), household=None):
    return Guest(gid, gid, household, group, frozenset(tags))


def load_build_demo_problem():
    spec = importlib.util.spec_from_file_location(
        "check_fixture", ROOT / "scripts" / "check_fixture.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.build_demo_problem


@pytest.fixture(scope="module")
def demo() -> Problem:
    return load_build_demo_problem()(str(CSV_PATH), str(HALL_PATH))


def objective(problem: Problem, assignment) -> int:
    e = evaluate(problem, assignment)
    return e.score - HARD_PENALTY * e.hard_violations


def greedy_assignment(problem: Problem) -> dict[str, str]:
    units = build_units(problem)
    start = greedy_initial(problem, units)
    return {gid: start[u.id] for u in units for gid in u.guest_ids}


def two_tables_of_four(household_sizes, groups) -> Problem:
    tables = (Table("t01", "T1", 4, "neutral", False), Table("t02", "T2", 4, "neutral", False))
    guests = []
    for h, (size, group) in enumerate(zip(household_sizes, groups, strict=True)):
        for _ in range(size):
            guests.append(G(f"g{len(guests) + 1:03d}", group, household=f"H{h}"))
    return Problem(tables, tuple(guests), ())


def synthetic_400() -> Problem:
    """400 guests, 44 tables of 10 seats, households of 1-5, 8 groups, 30 elders, 4 wheelchair
    users; 6 warm, 6 draughty and 6 accessible tables. Fully determined by random.Random(7)."""
    rng = random.Random(7)
    tables = tuple(
        Table(
            id=f"t{i:02d}",
            label=f"T{i}",
            capacity=10,
            warmth="warm" if i <= 6 else "draughty" if i > 38 else "neutral",
            accessible=4 <= i <= 9,  # 3 warm and 3 neutral tables; none draughty
        )
        for i in range(1, 45)
    )
    groups = [f"Group {k}" for k in range(1, 9)]
    rows: list[tuple[str, str]] = []  # (household, group) per guest
    while len(rows) < 400:
        size = min(rng.randint(1, 5), 400 - len(rows))
        household, group = f"Household {len(rows) + 1}", rng.choice(groups)
        rows.extend([(household, group)] * size)
    elders = set(rng.sample(range(400), 30))
    wheelchair = set(rng.sample(range(400), 4))
    guests = tuple(
        Guest(
            id=f"g{i + 1:03d}",
            name=f"Guest {i + 1}",
            household=household,
            group=group,
            tags=frozenset(
                tag
                for tag, chosen in (("elder", elders), ("wheelchair", wheelchair))
                if i in chosen
            ),
        )
        for i, (household, group) in enumerate(rows)
    )
    return Problem(tables, guests, ())


def test_every_guest_assigned_once(demo):
    s = solve(demo, 1)
    guest_ids = [g.id for g in demo.guests]
    assert sorted(s.assignment) == sorted(guest_ids)
    seated = [gid for ids in solution_to_candidate(s, demo)["assignment"].values() for gid in ids]
    assert sorted(seated) == sorted(guest_ids)
    assert len(seated) == len(set(seated)) == 120
    assert s.evaluation.metrics["guestsSeated"] == 120
    assert s.seed == 1
    assert s.iterations == DEFAULT_ITERATIONS


def test_fixture_zero_hard_violations(demo):
    best = pick_best([solution_to_candidate(solve(demo, seed), demo) for seed in (1, 2, 3, 4)])
    m = best["metrics"]
    assert best["hardViolations"] == 0
    assert best["violations"] == []
    assert m["apartSatisfied"] == m["apartTotal"] == 1
    assert m["togetherSatisfied"] == m["togetherTotal"] == 1
    assert m["eldersAtWarm"] >= 10


def test_deterministic_same_seed(demo):
    a = solve(demo, 1)
    b = solve(demo, 1)
    assert list(a.assignment.items()) == list(b.assignment.items())
    assert a.evaluation.score == b.evaluation.score


def test_deterministic_across_processes(demo):
    """Each Lambda worker is a separate process with its own hash seed; results must not move."""
    code = (
        "import json, sys\n"
        "sys.path.insert(0, sys.argv[1])\n"
        "from check_fixture import build_demo_problem\n"
        "from seating.search import solve\n"
        "s = solve(build_demo_problem(sys.argv[2], sys.argv[3]), 3, iterations=3000)\n"
        "print(json.dumps([s.assignment, s.evaluation.score]))\n"
    )
    s = solve(demo, 3, iterations=3000)
    expected = [s.assignment, s.evaluation.score]
    for hash_seed in ("0", "4242"):
        out = subprocess.run(
            [sys.executable, "-c", code, str(ROOT / "scripts"), str(CSV_PATH), str(HALL_PATH)],
            env={**os.environ, "PYTHONHASHSEED": hash_seed},
            capture_output=True,
            text=True,
            check=True,
        ).stdout
        assert json.loads(out) == expected


def test_iterations_zero_is_greedy(demo):
    start = greedy_assignment(demo)
    s = solve(demo, 1, iterations=0)
    assert s.assignment == start
    assert s.iterations == 0
    assert solve(demo, 2, iterations=0).assignment == start


def test_annealing_not_worse_than_greedy(demo):
    base = objective(demo, greedy_assignment(demo))
    for seed in (1, 2, 3):
        assert objective(demo, solve(demo, seed).assignment) >= base


def test_single_table():
    p = Problem(
        (Table("t01", "T1", 6, "warm", False),),
        (
            G("g001", "X", household="A"),
            G("g002", "X", ["elder"], household="A"),
            G("g003", "Y"),
            G("g004", "Y"),
            G("g005"),
        ),
        (),
    )
    validate_problem(p)
    s = solve(p, 1)
    assert s.assignment == {gid: "t01" for gid in ("g001", "g002", "g003", "g004", "g005")}
    assert s.evaluation.hard_violations == 0


def test_exact_fit_packing():
    p = two_tables_of_four([3, 1, 2, 2], ["X", "Y", "Y", "X"])
    validate_problem(p)
    for seed in (1, 2):
        s = solve(p, seed)
        assert s.evaluation.hard_violations == 0
        assert Counter(s.assignment.values()) == {"t01": 4, "t02": 4}


def test_unpackable_reports_violation():
    p = two_tables_of_four([3, 3, 2], ["X", "Y", "Z"])
    validate_problem(p)  # 8 guests for 8 seats, and every household fits one table
    s = solve(p, 1)
    codes = [v["code"] for v in s.evaluation.violations]
    assert s.evaluation.hard_violations >= 1
    assert "OVER_CAPACITY" in codes
    assert "TOGETHER_SPLIT" not in codes


def test_apart_pair_split():
    # The warm table and the shared group pull everyone to t01; the APART rule must win.
    p = Problem(
        (Table("t01", "T1", 4, "warm", False), Table("t02", "T2", 4, "neutral", False)),
        (
            G("g001", "X", household="A"),
            G("g002", "X", household="A"),
            G("g003", "X"),
            G("g004", "X"),
        ),
        (Constraint("c_000000000001", "APART", ("g002", "g003")),),
    )
    validate_problem(p)
    assert evaluate(p, greedy_assignment(p)).hard_violations == 0  # greedy keeps them apart
    for seed in (1, 2, 3):
        s = solve(p, seed)
        assert s.assignment["g001"] == s.assignment["g002"]
        assert s.assignment["g002"] != s.assignment["g003"]
        assert s.evaluation.hard_violations == 0
        assert s.evaluation.metrics["apartSatisfied"] == s.evaluation.metrics["apartTotal"] == 1


def test_wheelchair_and_elder_rules():
    tables = (
        Table("t01", "T1", 4, "warm", False),
        Table("t02", "T2", 4, "neutral", True),
        Table("t03", "T3", 4, "draughty", True),
    )
    p = Problem(
        tables,
        (
            G("g001", "X", ["wheelchair"]),
            G("g002", "X", ["elder"]),
            G("g003", "X", ["elder"], household="H"),
            G("g004", "X", household="H"),
            G("g005", "Y", ["elder", "wheelchair"]),
            G("g006", "Y"),
            G("g007", "X"),
        ),
        (),
    )
    validate_problem(p)
    by_table = {t.id: t for t in tables}
    for seed in (1, 2, 3):
        s = solve(p, seed)
        assert s.evaluation.hard_violations == 0
        assert s.assignment["g005"] == "t02"  # the only accessible table without a draught
        assert s.assignment["g003"] == s.assignment["g004"]
        for g in p.guests:
            t = by_table[s.assignment[g.id]]
            assert "wheelchair" not in g.tags or t.accessible
            assert "elder" not in g.tags or t.warmth != "draughty"


def test_pick_best_order():
    candidates = [
        {"seed": 1, "score": 900, "hardViolations": 1},
        {"seed": 4, "score": 10, "hardViolations": 0},
        {"seed": 2, "score": 10, "hardViolations": 0},
        {"seed": 3, "score": 5, "hardViolations": 0},
    ]
    assert pick_best(candidates)["seed"] == 2


def test_pick_best_empty_raises():
    with pytest.raises(ValueError):
        pick_best([])


def test_candidate_shape(demo):
    c = solution_to_candidate(solve(demo, 1), demo)
    assert set(c) == CANDIDATE_KEYS
    assert json.loads(json.dumps(c)) == c  # JSON-native types only (a tuple would not round-trip)
    assert list(c["assignment"]) == [t.id for t in demo.tables]
    assert c["seed"] == 1
    assert all(isinstance(c[k], int) for k in ("seed", "score", "hardViolations", "elapsedMs"))
    assert all(isinstance(v, int) for v in c["metrics"].values())


def test_large_400_guests_under_10s():
    p = synthetic_400()
    validate_problem(p)
    assert (len(p.guests), len(p.tables)) == (400, 44)
    assert {u.size for u in build_units(p)} == {1, 2, 3, 4, 5}
    assert len({g.group for g in p.guests}) == 8
    assert sum("elder" in g.tags for g in p.guests) == 30
    assert sum("wheelchair" in g.tags for g in p.guests) == 4
    warmth = Counter(t.warmth for t in p.tables)
    assert (warmth["warm"], warmth["draughty"], sum(t.accessible for t in p.tables)) == (6, 6, 6)
    s = solve(p, 1, iterations=20000)
    assert s.elapsed_ms < 10000
    assert s.evaluation.hard_violations == 0
