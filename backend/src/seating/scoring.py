"""Units, hard rules, soft score and metrics (ARCHITECTURE.md §4.2-§4.5)."""

from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from seating.models import Guest, Problem, Table

HARD_PENALTY = 1000
W_GROUP_PAIR = 1
W_ELDER_WARM = 6
W_GUEST_WARM = 1
W_DRAUGHT = 1
# Late-RSVP re-solve (R2 F3): per guest seated at a different table than in the keepSeatsFrom
# run. Only active when a previous plan is given; every other weight above is unchanged.
MOVE_PENALTY = 6


@dataclass(frozen=True)
class Unit:
    id: str  # smallest guest id in the unit
    guest_ids: tuple[str, ...]  # sorted
    size: int
    has_elder: bool
    needs_accessible: bool  # any member tagged wheelchair


def _household_key(household: str | None) -> str | None:
    if household is None:
        return None
    key = household.strip().casefold()
    return key or None


def build_units(problem: Problem) -> list[Unit]:
    parent: dict[str, str] = {g.id: g.id for g in problem.guests}

    def find(x: str) -> str:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a: str, b: str) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            if rb < ra:
                ra, rb = rb, ra
            parent[rb] = ra

    first_of_household: dict[str, str] = {}
    for g in problem.guests:
        key = _household_key(g.household)
        if key is None:
            continue
        if key in first_of_household:
            union(first_of_household[key], g.id)
        else:
            first_of_household[key] = g.id
    for c in problem.constraints:
        if c.kind == "TOGETHER":
            a, b = c.guest_ids
            if a in parent and b in parent:
                union(a, b)

    by_id = {g.id: g for g in problem.guests}
    members: dict[str, list[str]] = {}
    for gid in parent:
        members.setdefault(find(gid), []).append(gid)
    units = []
    for ids in members.values():
        ids.sort()
        units.append(
            Unit(
                id=ids[0],
                guest_ids=tuple(ids),
                size=len(ids),
                has_elder=any("elder" in by_id[i].tags for i in ids),
                needs_accessible=any("wheelchair" in by_id[i].tags for i in ids),
            )
        )
    units.sort(key=lambda u: u.id)
    return units


def apart_partners(problem: Problem) -> dict[str, frozenset[str]]:
    """Guest id -> ids it must not share a table with."""
    acc: dict[str, set[str]] = {}
    for c in problem.constraints:
        if c.kind == "APART":
            a, b = c.guest_ids
            acc.setdefault(a, set()).add(b)
            acc.setdefault(b, set()).add(a)
    return {k: frozenset(v) for k, v in acc.items()}


def pin_tables(problem: Problem, units: Sequence[Unit] | None = None) -> dict[str, str]:
    """Unit id -> table id for every unit that has a pinned member (PIN constraints)."""
    pins = [c for c in problem.constraints if c.kind == "PIN"]
    if not pins:
        return {}
    if units is None:
        units = build_units(problem)
    unit_of = {gid: u.id for u in units for gid in u.guest_ids}
    out: dict[str, str] = {}
    for c in pins:
        uid = unit_of.get(c.guest_ids[0])
        if uid is not None and c.table_id is not None:
            out.setdefault(uid, c.table_id)
    return out


def _apart_pairs(members: Sequence[Guest], partners: Mapping[str, frozenset[str]]) -> int:
    ids = {g.id for g in members}
    count = 0
    for g in members:
        for other in partners.get(g.id, ()):
            if other in ids and g.id < other:
                count += 1
    return count


def table_objective(
    table: Table,
    members: Sequence[Guest],
    partners: Mapping[str, frozenset[str]],
    previous: Mapping[str, str] | None = None,
) -> tuple[int, int]:
    """Return (soft score, hard count) for one table. Never counts TOGETHER_SPLIT.
    With `previous` (guest id -> table id of the keepSeatsFrom plan), each member who sat at a
    different table there costs MOVE_PENALTY; guests absent from `previous` cost nothing."""
    seated = len(members)
    groups = Counter(g.group for g in members if g.group is not None)
    score = W_GROUP_PAIR * sum(n * (n - 1) // 2 for n in groups.values())
    if table.warmth == "warm":
        for g in members:
            score += W_ELDER_WARM if "elder" in g.tags else W_GUEST_WARM
    elif table.warmth == "draughty":
        score -= W_DRAUGHT * seated
    if previous:
        score -= MOVE_PENALTY * sum(
            1 for g in members if previous.get(g.id, table.id) != table.id
        )

    hard = max(0, seated - table.capacity)
    hard += _apart_pairs(members, partners)
    if not table.accessible:
        hard += sum(1 for g in members if "wheelchair" in g.tags)
    if table.warmth == "draughty":
        hard += sum(1 for g in members if "elder" in g.tags)
    return score, hard


@dataclass(frozen=True)
class Evaluation:
    score: int
    hard_violations: int
    violations: list[dict]
    metrics: dict


def _check_assignment(problem: Problem, assignment: Mapping[str, str]) -> None:
    table_ids = {t.id for t in problem.tables}
    for g in problem.guests:
        tid = assignment.get(g.id)
        if tid is None:
            raise ValueError(f"guest {g.id} has no table")
        if tid not in table_ids:
            raise ValueError(f"guest {g.id} is assigned to unknown table {tid}")


def assignment_to_tables(problem: Problem, assignment: Mapping[str, str]) -> dict[str, list[str]]:
    """Every table id in problem order (empty list if unused), guest ids sorted."""
    _check_assignment(problem, assignment)
    out: dict[str, list[str]] = {t.id: [] for t in problem.tables}
    for g in problem.guests:
        out[assignment[g.id]].append(g.id)
    for ids in out.values():
        ids.sort()
    return out


def with_groupmate_pct(a: int, b: int) -> int:
    """Percent a/b rounded half-up with integers only; 100 when b == 0."""
    return (200 * a + b) // (2 * b) if b > 0 else 100


def _violation(code: str, table_id: str | None, guest_ids, message: str) -> dict:
    return {"code": code, "tableId": table_id, "guestIds": sorted(guest_ids), "message": message}


def evaluate(
    problem: Problem,
    assignment: Mapping[str, str],
    previous: Mapping[str, str] | None = None,
) -> Evaluation:
    """Score an assignment. Raises ValueError if a guest has no table or a table id is unknown.
    `previous` is the keepSeatsFrom plan (guest id -> table id); it adds the MOVE_PENALTY term."""
    seating = assignment_to_tables(problem, assignment)
    by_id = {g.id: g for g in problem.guests}
    partners = apart_partners(problem)

    score = 0
    hard = 0
    for t in problem.tables:
        s, h = table_objective(t, [by_id[i] for i in seating[t.id]], partners, previous)
        score += s
        hard += h

    violations: list[dict] = []
    for t in problem.tables:
        seated = len(seating[t.id])
        if seated > t.capacity:
            violations.append(
                _violation(
                    "OVER_CAPACITY",
                    t.id,
                    seating[t.id],
                    f"{t.label} has {seated} guests for {t.capacity} seats",
                )
            )
    for u in build_units(problem):
        k = len({assignment[i] for i in u.guest_ids})
        if k > 1:
            hard += k - 1
            violations.append(
                _violation(
                    "TOGETHER_SPLIT",
                    None,
                    u.guest_ids,
                    f"A household or keep-together rule is split across {k} tables",
                )
            )
    tables_by_id = {t.id: t for t in problem.tables}
    apart_satisfied = apart_total = together_satisfied = together_total = pins_kept = 0
    for c in problem.constraints:
        if c.kind == "PIN":
            gid = c.guest_ids[0]
            if assignment.get(gid) == c.table_id:
                pins_kept += 1
            else:
                hard += 1
                label = tables_by_id[c.table_id].label if c.table_id in tables_by_id else c.table_id
                violations.append(
                    _violation(
                        "PIN_BROKEN",
                        c.table_id,
                        [gid],
                        f"{gid} is pinned to {label} but sits elsewhere",
                    )
                )
            continue
        a, b = c.guest_ids
        same = assignment.get(a) is not None and assignment.get(a) == assignment.get(b)
        if c.kind == "APART":
            apart_total += 1
            if same:
                ida, idb = sorted(c.guest_ids)
                violations.append(
                    _violation(
                        "APART_BROKEN",
                        assignment[a],
                        c.guest_ids,
                        f"{ida} and {idb} must sit apart",
                    )
                )
            else:
                apart_satisfied += 1
        elif c.kind == "TOGETHER":
            together_total += 1
            if same:
                together_satisfied += 1
    for g in problem.guests:
        t = tables_by_id[assignment[g.id]]
        if "wheelchair" in g.tags and not t.accessible:
            violations.append(
                _violation(
                    "NOT_ACCESSIBLE",
                    t.id,
                    [g.id],
                    f"Wheelchair user {g.id} is at {t.label}, which has no wheelchair space",
                )
            )
    for g in problem.guests:
        t = tables_by_id[assignment[g.id]]
        if "elder" in g.tags and t.warmth == "draughty":
            violations.append(
                _violation(
                    "ELDER_IN_DRAUGHT", t.id, [g.id], f"Elder {g.id} is at draughty table {t.label}"
                )
            )

    grouped = [g for g in problem.guests if g.group is not None]
    b = len(grouped)
    group_counts = Counter((assignment[g.id], g.group) for g in grouped)
    a = sum(1 for g in grouped if group_counts[(assignment[g.id], g.group)] > 1)
    prev = previous or {}
    moved = sum(1 for g in problem.guests if prev.get(g.id, assignment[g.id]) != assignment[g.id])
    added = 0 if previous is None else sum(1 for g in problem.guests if g.id not in prev)
    metrics = {
        "guestsSeated": len(problem.guests),
        "tablesUsed": sum(1 for ids in seating.values() if ids),
        "eldersAtWarm": sum(
            1
            for g in problem.guests
            if "elder" in g.tags and tables_by_id[assignment[g.id]].warmth == "warm"
        ),
        "eldersTotal": sum(1 for g in problem.guests if "elder" in g.tags),
        "withGroupmatePct": with_groupmate_pct(a, b),
        "apartSatisfied": apart_satisfied,
        "apartTotal": apart_total,
        "togetherSatisfied": together_satisfied,
        "togetherTotal": together_total,
        "pinsKept": pins_kept,
        "guestsMoved": moved,
        "guestsAdded": added,
    }
    return Evaluation(score=score, hard_violations=hard, violations=violations, metrics=metrics)
