"""Late-RSVP re-seat with Google OR-Tools CP-SAT and a "Chaos Cap".

The annealing solver (search.py) stays the full solver. This module re-seats an existing plan
after late RSVPs with an exact model: every hard rule is a constraint (so a plan it returns has
zero violations), the number of EXISTING guests who change table is at most `cap` (guests with
no entry in `previous` never count), and the objective is lexicographic: fewest moves first,
then the highest soft score. When no plan fits, CP-SAT proves it, and we say which cap would work.

Pure: no AWS, no I/O. Imports ortools, so only the reseat-preview Lambda loads it.
"""

import time
from collections.abc import Mapping
from dataclasses import dataclass, field

from ortools.sat.python import cp_model

from seating.models import Problem
from seating.scoring import (
    W_DRAUGHT,
    W_ELDER_WARM,
    W_GROUP_PAIR,
    W_GUEST_WARM,
    build_units,
    evaluate,
    pin_tables,
)

CAP_OPTIONS: tuple[int | None, ...] = (0, 10, 20, 50, None)  # None = Unlimited
TIME_LIMIT_S = 8.0
MIN_MOVES_LIMIT_S = 5.0
WORKERS = 8


@dataclass
class ReseatResult:
    status: str  # OPTIMAL, FEASIBLE, INFEASIBLE, UNKNOWN
    cap: int | None
    assignment: dict[str, str] | None = None  # guest id -> table id, set for OPTIMAL/FEASIBLE
    moved: int | None = None
    added: int | None = None
    score: int | None = None
    metrics: dict = field(default_factory=dict)
    seconds: float = 0.0
    suggested_cap: int | None = None  # smallest cap option that fits (INFEASIBLE)
    unlimited_feasible: bool | None = None  # INFEASIBLE: does any plan exist with no cap?
    reason: str | None = None  # structural infeasibility (e.g. a guest with no allowed table)


class _Infeasible(Exception):
    pass


def _build(
    problem: Problem,
    previous: Mapping[str, str],
    cap: int | None,
    mode: str,
    hint: Mapping[str, str] | None = None,
):
    """Model, x vars (unit id, table id) -> BoolVar, units, and the move expression."""
    units = build_units(problem)
    by_id = {g.id: g for g in problem.guests}
    tables = problem.tables
    pins = pin_tables(problem, units)
    m = cp_model.CpModel()
    x: dict[tuple[str, str], cp_model.IntVar] = {}
    for u in units:
        for t in tables:
            ok = (t.accessible or not u.needs_accessible) and not (
                u.has_elder and t.warmth == "draughty"
            )
            if u.id in pins:
                ok = ok and t.id == pins[u.id]
            if ok:
                x[u.id, t.id] = m.NewBoolVar("")
        allowed = [x[u.id, t.id] for t in tables if (u.id, t.id) in x]
        if not allowed:
            raise _Infeasible(f"{by_id[u.id].name}'s household has no table it may sit at")
        m.AddExactlyOne(allowed)
    for t in tables:
        m.Add(sum(u.size * x[u.id, t.id] for u in units if (u.id, t.id) in x) <= t.capacity)
    owner = {gid: u.id for u in units for gid in u.guest_ids}
    for c in problem.constraints:
        if c.kind != "APART":
            continue
        a, b = owner[c.guest_ids[0]], owner[c.guest_ids[1]]
        if a == b:
            raise _Infeasible("An apart rule names two people who must also sit together")
        for t in tables:
            if (a, t.id) in x and (b, t.id) in x:
                m.Add(x[a, t.id] + x[b, t.id] <= 1)

    # Moves: existing guests whose table differs from `previous`; new guests cost nothing.
    moved_terms = []
    for u in units:
        for gid in u.guest_ids:
            old = previous.get(gid)
            if old is None:
                continue
            stay = x.get((u.id, old))
            moved_terms.append(1 - stay if stay is not None else 1)
    moved = sum(moved_terms)
    if cap is not None:
        m.Add(moved <= cap)

    if mode == "min_moves":
        m.Minimize(moved)
        return m, x, units, moved

    # Soft score, doubled so the group pair term n*n - n = 2 * pairs stays integral.
    obj: list = []
    span = 0
    groups = sorted({g.group for g in problem.guests if g.group})
    for t in tables:
        for u in units:
            if (u.id, t.id) not in x:
                continue
            members = [by_id[i] for i in u.guest_ids]
            w = 0
            if t.warmth == "warm":
                w = sum(W_ELDER_WARM if "elder" in g.tags else W_GUEST_WARM for g in members)
            elif t.warmth == "draughty":
                w = -W_DRAUGHT * len(members)
            if w:
                obj.append(2 * w * x[u.id, t.id])
                span += 2 * abs(w)
        for gr in groups:
            terms = [
                (sum(1 for i in u.guest_ids if by_id[i].group == gr), u.id)
                for u in units
                if (u.id, t.id) in x
            ]
            terms = [(k, uid) for k, uid in terms if k]
            if sum(k for k, _ in terms) < 2:
                continue
            n = m.NewIntVar(0, t.capacity, "")
            m.Add(n == sum(k * x[uid, t.id] for k, uid in terms))
            sq = m.NewIntVar(0, t.capacity**2, "")
            m.AddMultiplicationEquality(sq, [n, n])
            obj.append(W_GROUP_PAIR * (sq - n))
            span += W_GROUP_PAIR * t.capacity**2
    # One fewer move always beats any soft-score gain.
    m.Maximize(sum(obj) - (span + 1) * moved)

    base = previous if hint is None else hint
    for u in units:  # warm start: the hint plan, else everyone who had a seat keeps it
        olds = [base[g] for g in u.guest_ids if g in base]
        if olds:
            ot = max(set(olds), key=olds.count)
            for t in tables:
                if (u.id, t.id) in x:
                    m.AddHint(x[u.id, t.id], int(t.id == ot))
    return m, x, units, moved


def _run(problem, previous, cap, mode, limit, workers, hint=None):
    """(status name, assignment or None, seconds). Raises _Infeasible for structural cases."""
    model, x, units, _ = _build(problem, previous, cap, mode, hint)
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = limit
    solver.parameters.num_workers = workers
    t0 = time.perf_counter()
    status = solver.Solve(model)
    secs = time.perf_counter() - t0
    name = solver.StatusName(status)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return name, None, secs
    assignment = {}
    for u in units:
        for t in problem.tables:
            if (u.id, t.id) in x and solver.Value(x[u.id, t.id]):
                for gid in u.guest_ids:
                    assignment[gid] = t.id
    return name, assignment, secs


def _count_moved(problem: Problem, previous: Mapping[str, str], assignment) -> int:
    return sum(1 for g in problem.guests if g.id in previous and previous[g.id] != assignment[g.id])


def _next_cap(moves: int) -> int | None:
    for k in CAP_OPTIONS:
        if k is not None and k >= moves:
            return k
    return None


def reseat(
    problem: Problem,
    previous: Mapping[str, str],
    cap: int | None,
    time_limit: float = TIME_LIMIT_S,
    workers: int = WORKERS,
) -> ReseatResult:
    """Re-seat `problem` starting from `previous` (guest id -> table id of the current plan).
    Guests absent from `previous` are new and never count against `cap`; None = Unlimited."""
    if cap is not None and (not isinstance(cap, int) or isinstance(cap, bool) or cap < 0):
        raise ValueError("cap must be a non-negative integer or None")
    previous = {g: t for g, t in previous.items() if g in {x.id for x in problem.guests}}
    try:
        name, assignment, secs = _run(problem, previous, cap, "plan", time_limit, workers)
    except _Infeasible as exc:
        return ReseatResult("INFEASIBLE", cap, reason=str(exc), unlimited_feasible=False)

    if assignment is None:
        res = ReseatResult(name, cap, seconds=round(secs, 2))
        if name == "INFEASIBLE" and cap is not None:
            _suggest(problem, previous, cap, res, workers)
        elif name == "INFEASIBLE":
            res.unlimited_feasible = False
        elif cap is not None:  # UNKNOWN: timed out without a plan
            res.suggested_cap = _next_cap(cap + 1)
        return res

    ev = evaluate(problem, assignment, previous)
    if ev.hard_violations:  # the model enforces every hard rule; this is a bug guard
        raise RuntimeError(f"CP-SAT plan has {ev.hard_violations} hard violations")
    return ReseatResult(
        name,
        cap,
        assignment=assignment,
        moved=_count_moved(problem, previous, assignment),
        added=sum(1 for g in problem.guests if g.id not in previous),
        score=ev.score,
        metrics=ev.metrics,
        seconds=round(secs, 2),
    )


def _suggest(problem, previous, cap, res: ReseatResult, workers: int) -> None:
    """After a proof that `cap` is too tight: find how many moves are really needed and
    suggest the smallest cap option that covers it."""
    name, assignment, _ = _run(problem, previous, None, "min_moves", MIN_MOVES_LIMIT_S, workers)
    if assignment is None:
        res.unlimited_feasible = False if name == "INFEASIBLE" else None
        res.suggested_cap = _next_cap(cap + 1) if name != "INFEASIBLE" else None
        return
    res.unlimited_feasible = True
    res.suggested_cap = _next_cap(_count_moved(problem, previous, assignment))


def fallback_solve(
    problem: Problem,
    hint: Mapping[str, str],
    previous: Mapping[str, str] | None = None,
    time_limit: float = TIME_LIMIT_S,
    workers: int = WORKERS,
) -> ReseatResult:
    """Fallback for a full solve whose best annealing plan still breaks a hard rule. `hint` is
    that plan (a warm start). `previous` is the keepSeatsFrom plan, or None. No cap. A plan is
    returned only with zero hard violations; INFEASIBLE is a proof that none exists."""
    ids = {g.id for g in problem.guests}
    previous = {g: t for g, t in (previous or {}).items() if g in ids}
    try:
        name, assignment, secs = _run(problem, previous, None, "plan", time_limit, workers, hint)
    except _Infeasible as exc:
        return ReseatResult("INFEASIBLE", None, reason=str(exc), unlimited_feasible=False)
    if assignment is None:
        return ReseatResult(name, None, seconds=round(secs, 2))
    ev = evaluate(problem, assignment, previous or None)
    if ev.hard_violations:
        raise RuntimeError(f"CP-SAT plan has {ev.hard_violations} hard violations")
    return ReseatResult(
        name,
        None,
        assignment=assignment,
        moved=_count_moved(problem, previous, assignment),
        added=sum(1 for g in problem.guests if g.id not in previous),
        score=ev.score,
        metrics=ev.metrics,
        seconds=round(secs, 2),
    )
