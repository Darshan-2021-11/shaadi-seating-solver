"""reseat-preview, reseat-preview accept, and the CP-SAT fallback step of the solve workflow."""

import json
from pathlib import Path

import pytest

from api import get_event, reseat_accept, reseat_preview, rsvp, start_solve
from api.create_event import handler as create_handler
from api.import_guests import handler as import_handler
from fakes import make_http_event
from seating.search import solve
from workflow import cpsat_fallback, pick_best
from workflow.cpsat_fallback import IMPOSSIBLE_MESSAGE

ROOT = Path(__file__).resolve().parents[2]
CSV = (ROOT / "demo" / "fixtures" / "sharma-verma-wedding.csv").read_text()
HALL = json.loads((ROOT / "demo" / "fixtures" / "hall-demo.json").read_text())


def call(mod, method, path, eid, token, body, extra=None):
    params = {"eventId": eid, **(extra or {})}
    headers = {"x-edit-token": token} if token else {}
    r = mod.handler(make_http_event(method, path, params, body, headers), None)
    return r["statusCode"], json.loads(r["body"])


@pytest.fixture
def planned(repo, sfn):
    """Demo event with a saved (manual) plan from the annealing solver."""
    r = json.loads(create_handler(make_http_event("POST", "/events", body=HALL), None)["body"])
    eid, token = r["eventId"], r["editToken"]
    import_handler(
        make_http_event(
            "POST",
            f"/events/{eid}/guests",
            {"eventId": eid},
            {"csv": CSV},
            {"x-edit-token": token},
        ),
        None,
    )
    problem = repo.load_problem(eid)
    sol = solve(problem, seed=1)
    status, body = call(
        start_solve,
        "POST",
        f"/events/{eid}/solves",
        eid,
        token,
        {"manualAssignment": dict(sol.assignment)},
    )
    assert status == 201
    return eid, token, body["solve"]["runId"]


def assert_no_floats(obj, path="item"):
    """DynamoDB rejects Python floats; stored items must hold ints and strings only."""
    assert not isinstance(obj, float), f"float at {path}"
    if isinstance(obj, dict):
        for k, v in obj.items():
            assert_no_floats(v, f"{path}.{k}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            assert_no_floats(v, f"{path}[{i}]")


def add_late(eid, token, n=4):
    rows = [
        {"name": f"Late {i}", "household": "Late fam", "group": "Groom family"} for i in range(n)
    ]
    status, _ = call(rsvp, "POST", f"/events/{eid}/guests/rsvp", eid, token, {"add": rows})
    assert status == 200


def preview(eid, token, cap):
    return call(reseat_preview, "POST", f"/events/{eid}/reseat-preview", eid, token, {"cap": cap})


def test_preview_does_not_overwrite_plan(repo, planned):
    eid, token, run = planned
    add_late(eid, token)
    status, body = preview(eid, token, 10)
    assert status == 200
    p = body["preview"]
    assert p["status"] in ("OPTIMAL", "FEASIBLE")
    assert p["solve"]["status"] == "PREVIEW"
    assert_no_floats(repo.get_solve(eid, p["solve"]["runId"]))
    assert p["moved"] <= 10 and p["added"] == 4
    assert p["solve"]["result"]["hardViolations"] == 0
    # The event still shows the old plan; the preview is not "latest".
    ev = json.loads(
        get_event.handler(
            make_http_event(
                "GET", f"/events/{eid}", {"eventId": eid}, None, {"x-edit-token": token}
            ),
            None,
        )["body"]
    )["event"]
    assert ev["latestSolve"]["runId"] == run
    assert repo.get_latest_live_solve(eid)["runId"] == run


def test_accept_makes_it_current_and_is_idempotent(repo, planned):
    eid, token, run = planned
    add_late(eid, token)
    _, body = preview(eid, token, None)
    pid = body["preview"]["solve"]["runId"]
    path = f"/events/{eid}/reseat-preview/{pid}/accept"
    status, acc = call(reseat_accept, "POST", path, eid, token, {}, {"runId": pid})
    assert status == 200
    assert acc["solve"]["status"] == "DONE" and acc["solve"]["runId"] != run
    assert repo.get_latest_live_solve(eid)["runId"] == acc["solve"]["runId"]
    assert repo.get_solve(eid, pid)["status"] == "ACCEPTED"
    status2, again = call(reseat_accept, "POST", path, eid, token, {}, {"runId": pid})
    assert status2 == 200 and again["solve"]["runId"] == acc["solve"]["runId"]


def test_accept_stale_after_guest_change(repo, planned):
    eid, token, _ = planned
    add_late(eid, token)
    _, body = preview(eid, token, None)
    pid = body["preview"]["solve"]["runId"]
    add_late(eid, token, 1)
    status, err = call(
        reseat_accept,
        "POST",
        f"/events/{eid}/reseat-preview/{pid}/accept",
        eid,
        token,
        {},
        {"runId": pid},
    )
    assert status == 409 and err["error"]["code"] == "STALE_PREVIEW"


def test_infeasible_cap_reports_proof_and_suggestion(repo, planned):
    eid, token, _ = planned
    # Fill the hall so late guests force moves: remove nothing, add many singles.
    problem = repo.load_problem(eid)
    free = sum(t.capacity for t in problem.tables) - len(problem.guests)
    rows = [{"name": f"Extra {i}"} for i in range(free)]
    call(rsvp, "POST", f"/events/{eid}/guests/rsvp", eid, token, {"add": rows})
    status, body = preview(eid, token, 0)
    assert status == 200
    p = body["preview"]
    if p["status"] == "INFEASIBLE":
        assert p["solve"] is None
        assert "No plan fits with at most 0 people moving" in p["message"]
        assert p["suggestedCap"] in (10, 20, 50, None)
    else:  # a hall that fits everyone with no moves is also a valid outcome
        assert p["moved"] == 0


def test_preview_validation_and_auth(repo, planned):
    eid, token, _ = planned
    assert preview(eid, token, 7)[0] == 400
    assert call(reseat_preview, "POST", "", eid, token, {})[0] == 400
    assert preview(eid, "wrong", 10)[0] == 401
    assert preview(eid, None, 10)[0] == 401


def test_preview_needs_a_plan(repo, sfn):
    r = json.loads(create_handler(make_http_event("POST", "/events", body=HALL), None)["body"])
    eid, token = r["eventId"], r["editToken"]
    import_handler(
        make_http_event(
            "POST",
            f"/events/{eid}/guests",
            {"eventId": eid},
            {"csv": CSV},
            {"x-edit-token": token},
        ),
        None,
    )
    status, err = preview(eid, token, 10)
    assert status == 409 and err["error"]["code"] == "NO_PLAN"


# CP-SAT fallback inside the solve workflow


def candidate_with_violation(problem):
    """An annealing-style candidate that breaks the capacity rule, but a valid plan exists."""
    from seating.scoring import assignment_to_tables, evaluate

    a = {g.id: problem.tables[0].id for g in problem.guests}
    ev = evaluate(problem, a)
    return {
        "seed": 1,
        "score": ev.score,
        "hardViolations": ev.hard_violations,
        "violations": ev.violations,
        "assignment": assignment_to_tables(problem, a),
        "metrics": ev.metrics,
        "elapsedMs": 1,
    }


def running(repo, eid):
    item = {
        "PK": "EVENT#" + eid,
        "SK": "SOLVE#r1",
        "runId": "r1",
        "status": "RUNNING",
        "startedAt": "2026-01-01T00:00:00Z",
        "entity": "SOLVE",
    }
    repo.put_solve(eid, item)


def test_clean_solve_skips_fallback(repo, planned, monkeypatch):
    eid, _, _ = planned
    monkeypatch.setenv("CPSAT_FALLBACK", "1")
    problem = repo.load_problem(eid)
    good = solve(problem, seed=1)
    from seating.search import solution_to_candidate

    running(repo, eid)
    out = pick_best.handler(
        {"eventId": eid, "runId": "r1", "candidates": [solution_to_candidate(good, problem)]}, None
    )
    assert out["hardViolations"] == 0
    item = repo.get_solve(eid, "r1")
    assert item["status"] == "DONE" and item["result"]["solver"] == "annealing"


def test_broken_plan_is_held_then_fixed_by_cpsat(repo, planned, monkeypatch):
    eid, _, _ = planned
    monkeypatch.setenv("CPSAT_FALLBACK", "1")
    problem = repo.load_problem(eid)
    running(repo, eid)
    out = pick_best.handler(
        {"eventId": eid, "runId": "r1", "candidates": [candidate_with_violation(problem)]}, None
    )
    assert out["hardViolations"] > 0
    assert repo.get_solve(eid, "r1")["status"] == "RUNNING"  # held back: not DONE yet
    cpsat_fallback.handler({"eventId": eid, "runId": "r1"}, None)
    item = repo.get_solve(eid, "r1")
    assert item["status"] == "DONE"
    assert item["result"]["solver"] == "cpsat-fallback"
    assert item["result"]["hardViolations"] == 0
    assert_no_floats(item)
    assert "pendingResult" not in item or item["pendingResult"] is None


def test_impossible_keeps_annealing_plan_with_flag(repo, planned, monkeypatch):
    from seating.models import Guest, Problem, Table
    from seating.scoring import assignment_to_tables, evaluate

    tables = (Table("t1", "T1", 4, "neutral", False),)
    guests = (
        Guest("g1", "A", None, None, frozenset({"wheelchair"})),
        Guest("g2", "B", None, None, frozenset({"wheelchair"})),
    )
    problem = Problem(tables, guests, ())
    a = {"g1": "t1", "g2": "t1"}
    ev = evaluate(problem, a)
    pending = {
        "bestSeed": 1,
        "solver": "annealing",
        "score": ev.score,
        "hardViolations": ev.hard_violations,
        "violations": ev.violations,
        "assignment": assignment_to_tables(problem, a),
        "metrics": ev.metrics,
        "candidates": [],
    }
    out = cpsat_fallback.resolve(problem, pending, None, time_limit=5)
    assert out["hardRulesImpossible"] is True
    assert out["message"] == IMPOSSIBLE_MESSAGE
    assert out["hardViolations"] == ev.hard_violations  # annealing plan kept, never worse
    assert out["solver"] == "annealing"


def test_timeout_keeps_annealing_plan_with_flag(monkeypatch):
    from seating.cpsat import ReseatResult
    from seating.models import Guest, Problem, Table

    problem = Problem(
        (Table("t1", "T1", 4, "neutral", True),), (Guest("g1", "A", None, None, frozenset()),), ()
    )
    monkeypatch.setattr(
        cpsat_fallback, "fallback_solve", lambda *a, **k: ReseatResult("UNKNOWN", None)
    )
    pending = {
        "solver": "annealing",
        "hardViolations": 2,
        "assignment": {"t1": ["g1"]},
        "candidates": [],
    }
    out = cpsat_fallback.resolve(problem, pending, None)
    assert out["fallbackTimedOut"] is True and out["hardViolations"] == 2


def test_failed_fallback_promotes_annealing_plan(repo, planned, monkeypatch):
    eid, _, _ = planned
    monkeypatch.setenv("CPSAT_FALLBACK", "1")
    problem = repo.load_problem(eid)
    running(repo, eid)
    pick_best.handler(
        {"eventId": eid, "runId": "r1", "candidates": [candidate_with_violation(problem)]}, None
    )
    pick_best.handler({"eventId": eid, "runId": "r1", "finalizePending": True}, None)
    item = repo.get_solve(eid, "r1")
    assert item["status"] == "DONE" and item["result"]["fallbackTimedOut"] is True
    assert item["result"]["hardViolations"] > 0
