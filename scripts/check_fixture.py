"""Check the demo fixtures: python scripts/check_fixture.py <csv_path> <hall_path>."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend" / "src"))

import json  # noqa: E402
from collections import Counter, defaultdict  # noqa: E402
from dataclasses import replace  # noqa: E402

from seating.csv_import import parse_guests_csv, summarize_guests  # noqa: E402
from seating.errors import ValidationError  # noqa: E402
from seating.models import Problem  # noqa: E402
from seating.validate import (  # noqa: E402
    validate_event_input,
    validate_new_constraint,
    validate_problem,
)

EXPECTED = (
    "guests=120 households=40 groups=6 group_sizes=36,34,16,14,10,10 elders=14 wheelchair=2 "
    "max_household=6 households_consistent=ok elder_household_seats_ok=ok unique_names=ok "
    "named=ok tables=14 seats=140 warm=3 draughty=3 accessible=2 validate=ok"
)

# (name, household, group, tags) rows that must appear exactly, and named household sizes.
NAMED_ROWS = [
    ("Kamla Devi (Dadi)", "Sharma - Dadi", "Bride family", frozenset({"elder", "wheelchair"})),
    ("Ramesh Mama", "Ramesh Sharma family", "Bride family", frozenset()),
    ("Suresh Mama", "Suresh Sharma family", "Bride family", frozenset()),
    ("Pinky Sharma", "Pinky Sharma", "Bride family", frozenset()),
    ("Riya Verma", "Riya Verma", "Groom family", frozenset()),
    (
        "Col. Harbhajan Kapoor",
        "Kapoor family",
        "Family friends",
        frozenset({"elder", "wheelchair"}),
    ),
]
NAMED_SIZES = {
    "Sharma - Dadi": 2,
    "Ramesh Sharma family": 4,
    "Suresh Sharma family": 3,
    "Kapoor family": 2,
    "Pinky Sharma": 1,
    "Riya Verma": 1,
}
MAX_ELDER_HOUSEHOLD_SEATS = 26


def _read(path: str) -> str:
    return Path(path).read_text(encoding="utf-8")


def _guest_id(problem: Problem, name: str) -> str:
    matches = [g.id for g in problem.guests if g.name == name]
    if len(matches) != 1:
        raise ValidationError("UNKNOWN_GUEST", f"expected exactly one guest named {name}")
    return matches[0]


def build_demo_problem(csv_path: str, hall_path: str) -> Problem:
    hall = json.loads(_read(hall_path))
    _, tables = validate_event_input(hall["name"], hall["tables"])
    guests = parse_guests_csv(_read(csv_path))
    problem = Problem(tables=tuple(tables), guests=tuple(guests), constraints=())
    for kind, a, b in (
        ("APART", "Ramesh Mama", "Suresh Mama"),
        ("TOGETHER", "Pinky Sharma", "Riya Verma"),
    ):
        c = validate_new_constraint(problem, kind, [_guest_id(problem, a), _guest_id(problem, b)])
        problem = replace(problem, constraints=problem.constraints + (c,))
    return problem


def _ok(flag: bool) -> str:
    return "ok" if flag else "bad"


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: check_fixture.py <csv_path> <hall_path>", file=sys.stderr)
        return 2
    csv_path, hall_path = sys.argv[1], sys.argv[2]
    guests = parse_guests_csv(_read(csv_path))
    hall = json.loads(_read(hall_path))
    _, tables = validate_event_input(hall["name"], hall["tables"])
    summary = summarize_guests(guests)

    group_sizes = sorted(Counter(g.group for g in guests if g.group).values(), reverse=True)
    members: dict[str, list] = defaultdict(list)
    for g in guests:
        if g.household:
            members[g.household.strip().casefold()].append(g)
    max_household = max((len(m) for m in members.values()), default=0)
    consistent = all(g.household for g in guests) and all(
        len({g.group for g in m}) == 1 for m in members.values()
    )
    elder_seats = sum(len(m) for m in members.values() if any("elder" in g.tags for g in m))
    unique_names = len({g.name for g in guests}) == len(guests)
    rows = {(g.name, g.household, g.group, g.tags) for g in guests}
    named = all(r in rows for r in NAMED_ROWS) and all(
        len(members.get(h.casefold(), [])) == n for h, n in NAMED_SIZES.items()
    )

    try:
        validate_problem(build_demo_problem(csv_path, hall_path))
        validate = "ok"
    except ValidationError as e:
        validate = e.code

    line = (
        f"guests={summary['guests']} households={summary['households']} "
        f"groups={summary['groups']} group_sizes={','.join(str(n) for n in group_sizes)} "
        f"elders={summary['elders']} wheelchair={summary['wheelchair']} "
        f"max_household={max_household} households_consistent={_ok(consistent)} "
        f"elder_household_seats_ok={_ok(elder_seats <= MAX_ELDER_HOUSEHOLD_SEATS)} "
        f"unique_names={_ok(unique_names)} named={_ok(named)} "
        f"tables={len(tables)} seats={sum(t.capacity for t in tables)} "
        f"warm={sum(1 for t in tables if t.warmth == 'warm')} "
        f"draughty={sum(1 for t in tables if t.warmth == 'draughty')} "
        f"accessible={sum(1 for t in tables if t.accessible)} validate={validate}"
    )
    print(line)
    return 0 if line == EXPECTED else 1


if __name__ == "__main__":
    sys.exit(main())
