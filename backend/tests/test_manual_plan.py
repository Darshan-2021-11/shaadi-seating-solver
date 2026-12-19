import copy
import json
from pathlib import Path

import pytest

from api import evaluate_plan, get_event, get_solve, start_solve
from api.add_constraint import handler as add_handler
from api.create_event import handler as create_handler
from api.import_guests import handler as import_handler
from fakes import make_http_event

ROOT = Path(__file__).resolve().parents[2]
FIXTURE_CSV = (ROOT / "demo" / "fixtures" / "sharma-verma-wedding.csv").read_text()
HALL = json.loads((ROOT / "demo" / "fixtures" / "hall-demo.json").read_text())


@pytest.fixture
def ev(repo, sfn):
    r = json.loads(create_handler(make_http_event("POST", "/events", body=HALL), None)["body"])
    eid, token = r["eventId"], r["editToken"]
    p = {"eventId": eid}
    h = {"x-edit-token": token}
    import_handler(
        make_http_event("POST", f"/events/{eid}/guests", p, {"csv": FIXTURE_CSV}, h), None
    )
    return eid, token


def invert(a):
    out = {}
    for g, t in a.items():
        out.setdefault(t, []).append(g)
    return {t: sorted(g) for t, g in out.items()}


def call(mod, eid, token, body, path):
    headers = {"x-edit-token": token} if token else {}
    r = mod.handler(
        make_http_event("POST", f"/events/{eid}/{path}", {"eventId": eid}, body, headers), None
    )
    return r["statusCode"], json.loads(r["body"])


def full_assignment(repo, eid):
    problem = repo.load_problem(eid)
    tid = problem.tables[0].id
    return {g.id: tid for g in problem.guests}, problem


def snapshot(repo):
    return copy.deepcopy({k: v for k, v in vars(repo).items() if not k.startswith("__")})


def test_evaluate_valid_and_read_only(repo, ev):
    eid, token = ev
    a, _ = full_assignment(repo, eid)
    before = snapshot(repo)
    status, body = call(evaluate_plan, eid, token, {"assignment": a}, "evaluate")
    assert status == 200
    assert set(body) == {"metrics", "score", "violations"}
    assert body["metrics"]["guestsSeated"] == len(a)
    assert any(v["code"] == "OVER_CAPACITY" for v in body["violations"])
    assert repo.get_latest_solve(eid) is None
    assert snapshot(repo) == before


def test_evaluate_partial_and_unknown_422(repo, ev):
    eid, token = ev
    a, problem = full_assignment(repo, eid)
    partial = dict(list(a.items())[1:])
    assert call(evaluate_plan, eid, token, {"assignment": partial}, "evaluate")[0] == 422
    bad = dict(a)
    bad[problem.guests[0].id] = "t99"
    status, body = call(evaluate_plan, eid, token, {"assignment": bad}, "evaluate")
    assert (status, body["error"]["code"]) == (422, "INVALID_ASSIGNMENT")
    extra = dict(a, g999=problem.tables[0].id)
    assert call(evaluate_plan, eid, token, {"assignment": extra}, "evaluate")[0] == 422
    assert call(evaluate_plan, eid, token, {}, "evaluate")[0] == 422


def test_evaluate_counts_pins(repo, ev):
    eid, token = ev
    a, problem = full_assignment(repo, eid)
    gid = next(g.id for g in problem.guests if g.name == "Suresh Mama")
    other = "t06"
    r = add_handler(
        make_http_event(
            "POST",
            f"/events/{eid}/constraints",
            {"eventId": eid},
            {"kind": "PIN", "guestIds": [gid], "tableId": other},
            {"x-edit-token": token},
        ),
        None,
    )
    assert r["statusCode"] == 201
    _, body = call(evaluate_plan, eid, token, {"assignment": a}, "evaluate")
    assert any(v["code"] == "PIN_BROKEN" for v in body["violations"])
    assert body["metrics"]["pinsKept"] == 0
    a[gid] = other
    _, body = call(evaluate_plan, eid, token, {"assignment": a}, "evaluate")
    assert body["metrics"]["pinsKept"] == 1


def test_evaluate_401_404(repo, ev):
    eid, token = ev
    assert call(evaluate_plan, eid, None, {"assignment": {}}, "evaluate")[0] == 401
    assert call(evaluate_plan, "nope", token, {"assignment": {}}, "evaluate")[0] == 404


def test_manual_save(repo, sfn, ev):
    eid, token = ev
    a, _ = full_assignment(repo, eid)
    status, body = call(start_solve, eid, token, {"manualAssignment": a}, "solves")
    assert status == 201
    solve = body["solve"]
    assert solve["status"] == "DONE" and solve["executionArn"] is None
    got = solve["result"]["assignment"]
    assert {t: g for t, g in got.items() if g} == invert(a)
    assert sfn.calls == []
    item = repo.get_solve(eid, solve["runId"])
    assert item["source"] == "manual" and item["seed"] is None
    assert repo.get_latest_solve(eid)["runId"] == solve["runId"]
    r = get_solve.handler(
        make_http_event(
            "GET",
            f"/events/{eid}/solves/{solve['runId']}",
            {"eventId": eid, "runId": solve["runId"]},
            None,
            {"x-edit-token": token},
        ),
        None,
    )
    assert json.loads(r["body"])["solve"]["result"]["score"] == solve["result"]["score"]


def test_manual_save_401_422(repo, sfn, ev):
    eid, token = ev
    a, _ = full_assignment(repo, eid)
    assert call(start_solve, eid, None, {"manualAssignment": a}, "solves")[0] == 401
    partial = dict(list(a.items())[1:])
    status, body = call(start_solve, eid, token, {"manualAssignment": partial}, "solves")
    assert (status, body["error"]["code"]) == (422, "INVALID_ASSIGNMENT")
    assert repo.get_latest_solve(eid) is None


def test_features_ai_rules(repo, monkeypatch):
    r = json.loads(create_handler(make_http_event("POST", "/events", body=HALL), None)["body"])
    eid, token = r["eventId"], r["editToken"]

    def get():
        out = get_event.handler(
            make_http_event(
                "GET", f"/events/{eid}", {"eventId": eid}, None, {"x-edit-token": token}
            ),
            None,
        )
        return json.loads(out["body"])["event"]["features"]

    monkeypatch.delenv("AI_RULES_ENABLED", raising=False)
    assert get() == {"aiRules": False}
    monkeypatch.setenv("AI_RULES_ENABLED", "false")
    assert get() == {"aiRules": False}
    monkeypatch.setenv("AI_RULES_ENABLED", "true")
    assert get() == {"aiRules": True}
