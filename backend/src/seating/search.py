"""Seating search: greedy start, simulated annealing, best-of-seeds (ARCHITECTURE.md §4.9).

The search places whole units (§4.2), never single guests, so TOGETHER_SPLIT is always 0 in its
output. A unit with a pinned member (PIN rule, R2 F2) starts at its pin table and never moves.
With `previous` (the keepSeatsFrom plan, R2 F3) units start at their old table, new units are
placed greedily, and the objective gains -MOVE_PENALTY per guest away from their old table.
Without pins or `previous` the run is identical to the original solver.
A run is deterministic for a given (problem, seed, iterations): the only randomness is
random.Random(seed), and no step iterates over a set or depends on hash order.
"""

import math
import random
import time
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from seating.models import Guest, Problem, Table
from seating.scoring import (
    HARD_PENALTY,
    Evaluation,
    Unit,
    apart_partners,
    assignment_to_tables,
    build_units,
    evaluate,
    pin_tables,
    table_objective,
)

DEFAULT_ITERATIONS = 20000
T_START = 2.0
T_END = 0.01
MOVE_PROBABILITY = 0.5


@dataclass(frozen=True)
class Solution:
    seed: int
    assignment: dict[str, str]  # guest id -> table id
    evaluation: Evaluation  # from scoring.evaluate
    iterations: int
    elapsed_ms: int


def _objective(
    table: Table,
    members: Sequence[Guest],
    partners: Mapping[str, frozenset[str]],
    previous: Mapping[str, str] | None = None,
) -> int:
    """Search objective of one table: soft - HARD_PENALTY * hard."""
    soft, hard = table_objective(table, members, partners, previous)
    return soft - HARD_PENALTY * hard


def _passes_rules(table: Table, unit: Unit) -> bool:
    """The accessible and draught checks."""
    if unit.needs_accessible and not table.accessible:
        return False
    return not (unit.has_elder and table.warmth == "draughty")


def _apart_clash(
    guests: Sequence[Guest], seated: Sequence[Guest], partners: Mapping[str, frozenset[str]]
) -> bool:
    """True if a guest of the unit has an APART partner among the seated guests."""
    for g in guests:
        others = partners.get(g.id)
        if others and any(m.id in others for m in seated):
            return True
    return False


def start_tables(
    problem: Problem, units: list[Unit], previous: Mapping[str, str] | None = None
) -> dict[str, str]:
    """Unit id -> table id for units whose start table is fixed before the greedy pass: pinned
    units at their pin table, then (with `previous`) every other unit with a member in the old
    plan at the table most of those members used (ties: earliest table)."""
    fixed = pin_tables(problem, units)
    if previous:
        order = {t.id: i for i, t in enumerate(problem.tables)}
        for u in units:
            if u.id in fixed:
                continue
            old = [previous[g] for g in u.guest_ids if previous.get(g) in order]
            if old:
                fixed[u.id] = min(set(old), key=lambda t: (-old.count(t), order[t]))
    return fixed


def greedy_initial(
    problem: Problem,
    units: list[Unit],
    fixed: Mapping[str, str] | None = None,
    previous: Mapping[str, str] | None = None,
) -> dict[str, str]:
    """Unit id -> table id. Units in `fixed` (unit id -> table id) are placed first, as given.
    Deterministic: each other unit goes to the feasible table with the best soft gain (ties:
    earliest table); with no feasible table, to the table with the most remaining seats,
    preferring tables that pass the accessible and draught checks."""
    tables = problem.tables
    if units and not tables:
        raise ValueError("the problem has no tables")
    by_id = {g.id: g for g in problem.guests}
    partners = apart_partners(problem)
    seated: list[list[Guest]] = [[] for _ in tables]
    placed: dict[str, str] = {}
    if fixed:
        index = {t.id: i for i, t in enumerate(tables)}
        for u in units:
            if u.id in fixed:
                seated[index[fixed[u.id]]].extend(by_id[gid] for gid in u.guest_ids)
                placed[u.id] = fixed[u.id]
    soft = [table_objective(t, seated[i], partners, previous)[0] for i, t in enumerate(tables)]
    order = sorted(units, key=lambda u: (not u.needs_accessible, not u.has_elder, -u.size, u.id))
    for u in order:
        if u.id in placed:
            continue
        guests = [by_id[gid] for gid in u.guest_ids]
        best = -1
        best_gain = best_soft = 0
        for i, t in enumerate(tables):
            if (
                t.capacity - len(seated[i]) < u.size
                or not _passes_rules(t, u)
                or _apart_clash(guests, seated[i], partners)
            ):
                continue
            s = table_objective(t, seated[i] + guests, partners, previous)[0]
            if best < 0 or s - soft[i] > best_gain:
                best, best_gain, best_soft = i, s - soft[i], s
        if best < 0:
            allowed = [i for i, t in enumerate(tables) if _passes_rules(t, u)]
            pool = allowed or list(range(len(tables)))
            best = max(pool, key=lambda i: tables[i].capacity - len(seated[i]))
            best_soft = table_objective(tables[best], seated[best] + guests, partners, previous)[0]
        seated[best] = seated[best] + guests
        soft[best] = best_soft
        placed[u.id] = tables[best].id
    return {u.id: placed[u.id] for u in units}


def solve(
    problem: Problem,
    seed: int,
    iterations: int = DEFAULT_ITERATIONS,
    previous: Mapping[str, str] | None = None,
) -> Solution:
    """Greedy start, then simulated annealing with unit "move" and "swap" steps. Each step
    recomputes only the 2 affected tables. Returns the best plan seen. Pinned units never move.
    `previous` (guest id -> table id) is the keepSeatsFrom plan: it seeds the start and turns on
    the MOVE_PENALTY term."""
    t0 = time.perf_counter()
    rng = random.Random(seed)
    units = build_units(problem)
    partners = apart_partners(problem)
    tables = problem.tables
    by_id = {g.id: g for g in problem.guests}
    table_index = {t.id: i for i, t in enumerate(tables)}
    unit_guests = [[by_id[gid] for gid in u.guest_ids] for u in units]
    owner = {gid: k for k, u in enumerate(units) for gid in u.guest_ids}  # guest id -> unit index

    pinned = pin_tables(problem, units)
    locked = [u.id in pinned for u in units]  # unit index -> never moves
    start = greedy_initial(problem, units, start_tables(problem, units, previous), previous)
    where = [table_index[start[u.id]] for u in units]  # unit index -> table index
    members: list[list[Guest]] = [[] for _ in tables]
    for k, ti in enumerate(where):
        members[ti].extend(unit_guests[k])
    obj = [_objective(t, members[ti], partners, previous) for ti, t in enumerate(tables)]
    total = best_total = sum(obj)
    best_where = where.copy()

    n_units, n_tables = len(units), len(tables)
    for i in range(iterations if n_units else 0):
        temp = T_START * (T_END / T_START) ** (i / iterations)
        r = rng.random()
        if r < MOVE_PROBABILITY or n_units < 2:  # move unit u to table b
            u = rng.randrange(n_units)
            b = rng.randrange(n_tables)
            a, v = where[u], -1
            if a == b or locked[u]:
                continue
            new_a = [g for g in members[a] if owner[g.id] != u]
            new_b = members[b] + unit_guests[u]
        else:  # swap units u and v
            u = rng.randrange(n_units)
            v = rng.randrange(n_units)
            a, b = where[u], where[v]
            if a == b or locked[u] or locked[v]:
                continue
            new_a = [g for g in members[a] if owner[g.id] != u] + unit_guests[v]
            new_b = [g for g in members[b] if owner[g.id] != v] + unit_guests[u]
        obj_a = _objective(tables[a], new_a, partners, previous)
        obj_b = _objective(tables[b], new_b, partners, previous)
        delta = (obj_a + obj_b) - (obj[a] + obj[b])
        if delta >= 0 or rng.random() < math.exp(delta / temp):
            members[a], members[b] = new_a, new_b
            obj[a], obj[b] = obj_a, obj_b
            where[u] = b
            if v >= 0:
                where[v] = a
            total += delta
            if total > best_total:
                best_total = total
                best_where = where.copy()

    table_of = {gid: tables[best_where[k]].id for k, u in enumerate(units) for gid in u.guest_ids}
    assignment = {g.id: table_of[g.id] for g in problem.guests}
    evaluation = evaluate(problem, assignment, previous)
    return Solution(
        seed=seed,
        assignment=assignment,
        evaluation=evaluation,
        iterations=iterations,
        elapsed_ms=int((time.perf_counter() - t0) * 1000),
    )


def solution_to_candidate(solution: Solution, problem: Problem) -> dict:
    """The candidate JSON of ARCHITECTURE.md §7.3; only ints, strings, lists and dicts."""
    e = solution.evaluation
    return {
        "seed": solution.seed,
        "score": e.score,
        "hardViolations": e.hard_violations,
        "violations": [{**v, "guestIds": list(v["guestIds"])} for v in e.violations],
        "assignment": assignment_to_tables(problem, solution.assignment),
        "metrics": dict(e.metrics),
        "elapsedMs": solution.elapsed_ms,
    }


def pick_best(candidates: list[dict]) -> dict:
    """Fewest hard violations, then highest score, then lowest seed."""
    if not candidates:
        raise ValueError("pick_best needs at least one candidate")
    return min(candidates, key=lambda c: (c["hardViolations"], -c["score"], c["seed"]))
