"""R2 F2 (PIN rules) and F3 (late RSVP, keepSeatsFrom re-solve), task T18a."""

import hashlib
import importlib.util
import json
from dataclasses import replace
from pathlib import Path

import pytest

from api.add_constraint import handler as constraint_handler
from api.create_event import handler as create_handler
from api.delete_constraint import handler as delete_constraint_handler
from api.get_event import handler as get_event_handler
from api.import_guests import handler as import_handler
from api.rsvp import handler as rsvp_handler
from api.start_solve import handler as start_handler
from fakes import make_http_event
from seating.errors import ValidationError
from seating.models import Constraint, Guest
from seating.scoring import MOVE_PENALTY, build_units, evaluate
from seating.search import pick_best, solution_to_candidate, solve
from seating.validate import validate_new_constraint
from workflow import pick_best as pick_best_step
from workflow import prepare, solve_worker

ROOT = Path(__file__).resolve().parents[2]
CSV_PATH = ROOT / "demo" / "fixtures" / "sharma-verma-wedding.csv"
HALL_PATH = ROOT / "demo" / "fixtures" / "hall-demo.json"
FIXTURE_CSV = CSV_PATH.read_text()
HALL = json.loads(HALL_PATH.read_text())
SEEDS = (1, 2, 3, 4)

# sha256 of json.dumps(sorted(assignment.items())) for the demo problem, seeds 1-4, default
# iterations, computed on main at f0a07ef before T18a changed the solver.
BASELINE_PLAN_HASHES = {
    1: "141fbeedbcd77e20f56f740e3af34cc3a5697c40c886c306bfef8ecc8625ff22",
    2: "a9a829ef0ba01cca3a545edb5185cd917bd9eb3f33084d19545ac784d4a14b43",
    3: "aa861e395070c2431ad1409d75a16675e765122c8c19db27afa666cdf5d43599",
    4: "66bf374a1578ea654e1bdb19c10c036edb75764dfef2739e63de0556940f7a96",
}
BASELINE_SCORES = {1: 528, 2: 522, 3: 518, 4: 543}

FAMILY = [
    {"name": "Late Guest One", "household": "Late family", "group": "Groom family"},
    {"name": "Late Guest Two", "household": "Late family", "group": "Groom family"},
    {"name": "Late Guest Three", "household": "Late family", "group": "Groom family"},
    {"name": "Late Guest Four", "household": "Late family", "group": "Groom family",
     "tags": "elder"},
]


def demo_problem():
    spec = importlib.util.spec_from_file_location(
        "check_fixture", ROOT / "scripts" / "check_fixture.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.build_demo_problem(str(CSV_PATH), str(HALL_PATH))


def plan_hash(assignment) -> str:
    return hashlib.sha256(json.dumps(sorted(assignment.items())).encode()).hexdigest()


def gid(problem, name):
    (match,) = [g.id for g in problem.guests if g.name == name]
    return match


# ---------------------------------------------------------------- solver regression and pins


@pytest.mark.parametrize("seed", SEEDS)
def test_no_pins_no_keep_matches_stored_plan_hash(seed):
    s = solve(demo_problem(), seed)
    assert plan_hash(s.assignment) == BASELINE_PLAN_HASHES[seed]
    assert s.evaluation.score == BASELINE_SCORES[seed]
    assert s.evaluation.metrics["pinsKept"] == 0
    assert s.evaluation.metrics["guestsMoved"] == s.evaluation.metrics["guestsAdded"] == 0


def with_pin(problem, name, table_id):
    c = validate_new_constraint(problem, "PIN", [gid(problem, name)], table_id)
    return replace(problem, constraints=problem.constraints + (c,))


@pytest.mark.parametrize("seed", SEEDS)
def test_pinned_unit_never_moves(seed):
    # Bhardwaj elders would rather sit at a warm table; pin one to neutral T5 (t05).
    problem = with_pin(demo_problem(), "Omprakash Bhardwaj", "t05")
    elder = gid(problem, "Omprakash Bhardwaj")
    unit = next(u for u in build_units(problem) if elder in u.guest_ids)
    s = solve(problem, seed)
    assert {s.assignment[g] for g in unit.guest_ids} == {"t05"}
    assert s.evaluation.hard_violations == 0
    assert s.evaluation.metrics["pinsKept"] == 1


def test_pin_broken_is_a_hard_violation():
    problem = with_pin(demo_problem(), "Omprakash Bhardwaj", "t05")
    s = solve(problem, 1, iterations=500)
    moved = dict(s.assignment)
    for g in problem.guests:
        if g.household == "Bhardwaj family":
            moved[g.id] = "t01" if s.assignment[g.id] != "t01" else "t02"
    e = evaluate(problem, moved)
    assert e.metrics["pinsKept"] == 0
    assert any(v["code"] == "PIN_BROKEN" for v in e.violations)


def test_move_penalty_only_with_previous():
    problem = demo_problem()
    s = solve(problem, 1, iterations=500)
    base = evaluate(problem, s.assignment)
    previous = dict(s.assignment)
    moved_one = dict(s.assignment)
    dadi = gid(problem, "Kamla Devi (Dadi)")
    previous[dadi] = "t99"  # the guest "sat" elsewhere in the old plan
    e = evaluate(problem, moved_one, previous)
    assert e.score == base.score - MOVE_PENALTY
    assert e.metrics["guestsMoved"] == 1 and e.metrics["guestsAdded"] == 0


# ---------------------------------------------------------------- pin validation (seating)


def expect_code(problem, guest, table_id, code):
    with pytest.raises(ValidationError) as exc:
        validate_new_constraint(problem, "PIN", [gid(problem, guest)], table_id)
    assert exc.value.code == code, exc.value.message


def test_pin_unknown_table():
    expect_code(demo_problem(), "Ramesh Mama", "t99", "INVALID_CONSTRAINT")


def test_pin_household_must_fit_counting_other_pins():
    p = demo_problem()
    p = with_pin(p, "Rajesh Sharma", "t05")  # household of 6
    p = with_pin(p, "Ramesh Mama", "t05")  # household of 4 -> 10/10
    expect_code(p, "Vikas Saxena", "t05", "INVALID_CONSTRAINT")  # household of 2


def test_pin_wheelchair_needs_accessible_table():
    p = demo_problem()
    expect_code(p, "Kamla Devi (Dadi)", "t01", "INVALID_CONSTRAINT")
    expect_code(p, "Lalita Bai", "t01", "INVALID_CONSTRAINT")  # same household as Dadi
    assert validate_new_constraint(p, "PIN", [gid(p, "Kamla Devi (Dadi)")], "t03").kind == "PIN"


def test_pin_elder_not_draughty():
    expect_code(demo_problem(), "Omprakash Bhardwaj", "t12", "INVALID_CONSTRAINT")


def test_pin_household_members_to_different_tables():
    p = with_pin(demo_problem(), "Ramesh Mama", "t05")
    expect_code(p, "Usha Sharma", "t06", "CONFLICTING_CONSTRAINTS")


def test_pin_contradicts_apart_rule():
    p = with_pin(demo_problem(), "Ramesh Mama", "t05")  # APART Ramesh/Suresh in the demo
    expect_code(p, "Suresh Mama", "t05", "CONFLICTING_CONSTRAINTS")
    assert validate_new_constraint(p, "PIN", [gid(p, "Suresh Mama")], "t06").table_id == "t06"


def test_pin_shape_and_duplicate():
    p = demo_problem()
    for guest_ids, table_id in ((["g001", "g002"], "t03"), (["g001"], None), ("g001", "t03")):
        with pytest.raises(ValidationError) as exc:
            validate_new_constraint(p, "PIN", guest_ids, table_id)
        assert exc.value.code == "INVALID_CONSTRAINT"
    with pytest.raises(ValidationError) as exc:
        validate_new_constraint(p, "PIN", ["g999"], "t03")
    assert exc.value.code == "UNKNOWN_GUEST"
    p = with_pin(p, "Ramesh Mama", "t05")
    expect_code(p, "Ramesh Mama", "t05", "DUPLICATE_CONSTRAINT")


def test_together_rule_cannot_join_units_pinned_apart():
    p = with_pin(demo_problem(), "Ramesh Mama", "t05")
    p = with_pin(p, "Vikas Saxena", "t06")
    with pytest.raises(ValidationError) as exc:
        validate_new_constraint(p, "TOGETHER", [gid(p, "Ramesh Mama"), gid(p, "Vikas Saxena")])
    assert exc.value.code == "CONFLICTING_CONSTRAINTS"


# ---------------------------------------------------------------- HTTP: pins and rsvp


def call(handler, method, path, params, body, auth):
    r = handler(make_http_event(method, path, params, body, auth), None)
    return r["statusCode"], json.loads(r["body"])


@pytest.fixture
def event(repo, sfn):
    r = create_handler(make_http_event("POST", "/events", body=HALL), None)
    body = json.loads(r["body"])
    event_id, auth = body["eventId"], {"x-edit-token": body["editToken"]}
    return event_id, auth


@pytest.fixture
def imported(event):
    event_id, auth = event
    status, body = call(
        import_handler, "POST", f"/events/{event_id}/guests", {"eventId": event_id},
        {"csv": FIXTURE_CSV}, auth,
    )
    assert status == 201
    return event_id, auth, {g["name"]: g["id"] for g in body["guests"]}


def add_rule(event_id, auth, body):
    return call(
        constraint_handler, "POST", f"/events/{event_id}/constraints", {"eventId": event_id},
        body, auth,
    )


def rsvp(event_id, auth, body):
    return call(
        rsvp_handler, "POST", f"/events/{event_id}/guests/rsvp", {"eventId": event_id}, body, auth
    )


def test_pin_http_roundtrip(repo, imported):
    event_id, auth, ids = imported
    status, body = add_rule(
        event_id, auth, {"kind": "PIN", "guestIds": [ids["Omprakash Bhardwaj"]], "tableId": "t01"}
    )
    assert status == 201
    con = body["constraint"]
    assert con["kind"] == "PIN" and con["tableId"] == "t01"
    assert con["guestIds"] == [ids["Omprakash Bhardwaj"]]
    assert repo.items[("EVENT#" + event_id, "CON#" + con["id"])]["tableId"] == "t01"

    status, body = call(get_event_handler, "GET", f"/events/{event_id}", {"eventId": event_id},
                        None, auth)
    assert status == 200
    assert [c["tableId"] for c in body["event"]["constraints"]] == ["t01"]

    status, body = add_rule(
        event_id, auth, {"kind": "PIN", "guestIds": [ids["Omprakash Bhardwaj"]], "tableId": "t01"}
    )
    assert (status, body["error"]["code"]) == (409, "DUPLICATE_CONSTRAINT")
    for bad, code in (
        ({"kind": "PIN", "guestIds": [ids["Kamla Devi (Dadi)"]], "tableId": "t01"},
         "INVALID_CONSTRAINT"),
        ({"kind": "PIN", "guestIds": [ids["Jagdish Mishra"]], "tableId": "t13"},
         "INVALID_CONSTRAINT"),
        ({"kind": "PIN", "guestIds": [ids["Vinod Bhardwaj"]], "tableId": "t02"},
         "CONFLICTING_CONSTRAINTS"),
        ({"kind": "PIN", "guestIds": [ids["Ramesh Mama"]], "tableId": "t77"},
         "INVALID_CONSTRAINT"),
    ):
        status, body = add_rule(event_id, auth, bad)
        assert (status, body["error"]["code"]) == (422, code)

    status, body = call(
        delete_constraint_handler, "DELETE", f"/events/{event_id}/constraints/{con['id']}",
        {"eventId": event_id, "constraintId": con["id"]}, None, auth,
    )
    assert status == 200


def test_rsvp_before_import_409(event):
    event_id, auth = event
    status, body = rsvp(event_id, auth, {"add": FAMILY})
    assert (status, body["error"]["code"]) == (409, "GUESTS_NOT_IMPORTED")


def test_rsvp_needs_token(imported):
    event_id, _, _ = imported
    status, body = rsvp(event_id, {}, {"add": FAMILY})
    assert (status, body["error"]["code"]) == (401, "UNAUTHORIZED")


def test_rsvp_add_and_remove(repo, imported):
    event_id, auth, ids = imported
    status, body = add_rule(
        event_id, auth, {"kind": "APART", "guestIds": [ids["Ramesh Mama"], ids["Suresh Mama"]]}
    )
    assert status == 201
    apart_id = body["constraint"]["id"]
    status, body = add_rule(
        event_id, auth, {"kind": "PIN", "guestIds": [ids["Ramesh Mama"]], "tableId": "t05"}
    )
    pin_id = body["constraint"]["id"]
    status, body = add_rule(
        event_id, auth, {"kind": "TOGETHER", "guestIds": [ids["Pinky Sharma"], ids["Riya Verma"]]}
    )
    together_id = body["constraint"]["id"]

    status, body = rsvp(
        event_id, auth, {"add": FAMILY, "remove": [ids["Suresh Mama"], ids["Ramesh Mama"]]}
    )
    assert status == 200, body
    assert set(body) == {"guestCount", "summary", "added", "removed", "removedConstraints"}
    assert body["guestCount"] == 120 + 4 - 2
    assert [g["id"] for g in body["added"]] == ["g121", "g122", "g123", "g124"]
    assert body["added"][3]["tags"] == ["elder"]
    assert body["added"][0]["household"] == "Late family"
    assert body["removed"] == [ids["Suresh Mama"], ids["Ramesh Mama"]]
    assert sorted(body["removedConstraints"]) == sorted([apart_id, pin_id])
    assert body["summary"]["guests"] == 122

    pk = "EVENT#" + event_id
    assert (pk, "CON#" + apart_id) not in repo.items
    assert (pk, "CON#" + pin_id) not in repo.items
    assert (pk, "CON#" + together_id) in repo.items
    guests_item = repo.items[(pk, "GUESTS")]
    assert guests_item["version"] == 1 and guests_item["lastGuestNum"] == 124
    assert repo.items[(pk, "META")]["guestCount"] == 122
    assert repo.items[(pk, "META")]["constraintCount"] == 1

    # ids are never reused: remove the newest guest, then add one more
    status, body = rsvp(event_id, auth, {"remove": ["g124"]})
    assert status == 200 and body["added"] == []
    status, body = rsvp(event_id, auth, {"add": [{"name": "Another", "elder": True}]})
    assert status == 200
    assert body["added"][0]["id"] == "g125" and body["added"][0]["tags"] == ["elder"]
    assert repo.items[(pk, "GUESTS")]["version"] == 3


def test_rsvp_version_conflict_409(repo, imported, monkeypatch):
    event_id, auth, _ = imported
    original = repo.get_event_items

    def racing(eid):
        out = original(eid)
        repo.items[("EVENT#" + eid, "GUESTS")]["version"] = 7  # someone else wrote meanwhile
        return out

    monkeypatch.setattr(repo, "get_event_items", racing)
    status, body = rsvp(event_id, auth, {"add": FAMILY})
    assert (status, body["error"]["code"]) == (409, "CONFLICT")


def test_rsvp_guests_over_seats_422(imported):
    event_id, auth, _ = imported  # 120 guests, 140 seats
    rows = [{"name": f"Extra {i}"} for i in range(21)]
    status, body = rsvp(event_id, auth, {"add": rows})
    assert (status, body["error"]["code"]) == (422, "NOT_ENOUGH_SEATS")


def test_rsvp_over_400_guests_422(repo, sfn):
    hall = {"name": "Big", "tables": [
        {"label": f"T{i}", "capacity": 20, "warmth": "neutral", "accessible": True}
        for i in range(20)
    ]}
    r = create_handler(make_http_event("POST", "/events", body=hall), None)
    body = json.loads(r["body"])
    event_id, auth = body["eventId"], {"x-edit-token": body["editToken"]}
    csv = "name\n" + "\n".join(f"Guest {i}" for i in range(400))
    status, _ = call(import_handler, "POST", f"/events/{event_id}/guests",
                     {"eventId": event_id}, {"csv": csv}, auth)
    assert status == 201
    status, body = rsvp(event_id, auth, {"add": [{"name": "One more"}]})
    assert (status, body["error"]["code"]) == (422, "INVALID_EVENT")


def test_rsvp_bad_input(imported):
    event_id, auth, _ = imported
    for payload, expected in (
        ({}, (400, "BAD_REQUEST")),
        ({"add": "x"}, (400, "BAD_REQUEST")),
        ({"remove": [1]}, (400, "BAD_REQUEST")),
        ({"add": [{"name": ""}]}, (422, "INVALID_GUEST")),
        ({"add": [{"name": "X", "tags": "vip"}]}, (422, "INVALID_GUEST")),
        ({"add": [{"name": "X", "elder": "yes"}]}, (422, "INVALID_GUEST")),
        ({"remove": ["g999"]}, (422, "UNKNOWN_GUEST")),
    ):
        status, body = rsvp(event_id, auth, payload)
        assert (status, body["error"]["code"]) == expected, payload


# ---------------------------------------------------------------- keepSeatsFrom


def run_pipeline(repo, sfn, event_id, auth, body):
    status, resp = call(start_handler, "POST", f"/events/{event_id}/solves",
                        {"eventId": event_id}, body, auth)
    assert status == 202, resp
    execution_input = json.loads(sfn.calls[-1]["input"])
    prepared = prepare.handler(execution_input, None)
    run_id0 = execution_input["runId"]
    candidates = [
        solve_worker.handler(
            {"eventId": event_id, "runId": run_id0, "seed": s,
             "iterations": prepared["iterations"]},
            None
        )
        for s in prepared["seeds"]
    ]
    pick_best_step.handler({**prepared, "candidates": candidates}, None)
    run_id = execution_input["runId"]
    item = repo.get_solve(event_id, run_id)
    assert item["status"] == "DONE"
    return run_id, execution_input, item["result"]


def test_start_solve_keep_seats_errors(repo, sfn, imported):
    event_id, auth, _ = imported
    for body, expected in (
        ({"keepSeatsFrom": 5}, (400, "BAD_REQUEST")),
        ({"keepSeatsFrom": "r20260101T000000Z-abcdef"}, (404, "NOT_FOUND")),
    ):
        status, resp = call(start_handler, "POST", f"/events/{event_id}/solves",
                            {"eventId": event_id}, body, auth)
        assert (status, resp["error"]["code"]) == expected
    status, resp = call(start_handler, "POST", f"/events/{event_id}/solves",
                        {"eventId": event_id}, {}, auth)
    running = resp["solve"]["runId"]
    status, resp = call(start_handler, "POST", f"/events/{event_id}/solves",
                        {"eventId": event_id}, {"keepSeatsFrom": running}, auth)
    assert (status, resp["error"]["code"]) == (422, "SOLVE_NOT_DONE")


def test_keep_seats_from_after_family_of_4(repo, sfn, imported, capsys):
    event_id, auth, ids = imported
    status, _ = add_rule(
        event_id, auth, {"kind": "PIN", "guestIds": [ids["Omprakash Bhardwaj"]], "tableId": "t01"}
    )
    assert status == 201
    first_id, first_input, first = run_pipeline(repo, sfn, event_id, auth, {})
    assert "keepSeatsFrom" not in first_input
    assert first["metrics"]["pinsKept"] == 1
    assert first["metrics"]["guestsMoved"] == first["metrics"]["guestsAdded"] == 0

    status, body = rsvp(event_id, auth, {"add": FAMILY})
    assert status == 200
    _, second_input, second = run_pipeline(
        repo, sfn, event_id, auth, {"keepSeatsFrom": first_id}
    )
    assert second_input["keepSeatsFrom"] == first_id
    m = second["metrics"]
    with capsys.disabled():
        print(
            f"\n[T18a] keepSeatsFrom demo: guestsMoved={m['guestsMoved']} "
            f"guestsAdded={m['guestsAdded']} pinsKept={m['pinsKept']} "
            f"hard={second['hardViolations']} score={second['score']}"
        )
    assert m["guestsAdded"] == 4
    assert m["guestsMoved"] <= m["guestsAdded"] * 3
    assert m["pinsKept"] == 1
    assert second["hardViolations"] == 0


def test_keep_seats_solver_seeds_from_previous():
    problem = demo_problem()
    best = pick_best([solution_to_candidate(solve(problem, s), problem) for s in SEEDS])
    previous = {g: t for t, gs in best["assignment"].items() for g in gs}
    extra = tuple(
        Guest(f"g{121 + i}", f"Late {i}", "Late family", "Groom family", frozenset())
        for i in range(4)
    )
    grown = replace(problem, guests=problem.guests + extra)
    sols = [solve(grown, s, previous=previous) for s in SEEDS]
    for s in sols:
        assert s.evaluation.metrics["guestsAdded"] == 4
        assert s.evaluation.hard_violations == 0
    assert min(s.evaluation.metrics["guestsMoved"] for s in sols) <= 12
    assert isinstance(Constraint("c_x", "PIN", ("g001",), "t03").table_id, str)
