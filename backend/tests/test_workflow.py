import json
from pathlib import Path

import pytest

from api.add_constraint import handler as constraint_handler
from api.create_event import handler as create_handler
from api.import_guests import handler as import_handler
from api.start_solve import handler as start_handler
from fakes import make_http_event
from workflow import mark_failed, pick_best, prepare, solve_worker
from workflow.prepare import ProblemInvalid

ROOT = Path(__file__).resolve().parents[2]
FIXTURE_CSV = (ROOT / "demo" / "fixtures" / "sharma-verma-wedding.csv").read_text()
HALL = json.loads((ROOT / "demo" / "fixtures" / "hall-demo.json").read_text())


def create():
    r = create_handler(make_http_event("POST", "/events", body=HALL), None)
    body = json.loads(r["body"])
    return body["eventId"], {"x-edit-token": body["editToken"]}


def start(event_id, auth):
    ev = make_http_event("POST", f"/events/{event_id}/solves", {"eventId": event_id}, {}, auth)
    r = start_handler(ev, None)
    assert r["statusCode"] == 202
    return r


@pytest.fixture
def started(repo, sfn):
    event_id, auth = create()
    params = {"eventId": event_id}
    r = import_handler(
        make_http_event("POST", f"/events/{event_id}/guests", params, {"csv": FIXTURE_CSV}, auth),
        None,
    )
    ids = {g["name"]: g["id"] for g in json.loads(r["body"])["guests"]}
    for kind, a, b in (
        ("APART", "Ramesh Mama", "Suresh Mama"),
        ("TOGETHER", "Pinky Sharma", "Riya Verma"),
    ):
        ev = make_http_event(
            "POST",
            f"/events/{event_id}/constraints",
            params,
            {"kind": kind, "guestIds": [ids[a], ids[b]]},
            auth,
        )
        assert constraint_handler(ev, None)["statusCode"] == 201
    start(event_id, auth)
    execution_input = json.loads(sfn.calls[0]["input"])
    return event_id, execution_input


def test_pipeline_done_with_zero_hard_violations(repo, started):
    event_id, execution_input = started
    run_id = execution_input["runId"]
    prepared = prepare.handler(execution_input, None)
    assert prepared == execution_input
    candidates = [
        solve_worker.handler(
            {"eventId": event_id, "seed": seed, "iterations": prepared["iterations"]}, None
        )
        for seed in prepared["seeds"]
    ]
    # Step Functions passes JSON, so round-trip the candidates.
    candidates = json.loads(json.dumps(candidates))
    out = pick_best.handler({**prepared, "candidates": candidates}, None)
    assert out["runId"] == run_id
    assert out["hardViolations"] == 0

    item = repo.get_solve(event_id, run_id)
    assert item["status"] == "DONE"
    assert item["finishedAt"]
    result = item["result"]
    assert result["hardViolations"] == 0
    assert result["bestSeed"] == out["bestSeed"]
    assert [c["seed"] for c in result["candidates"]] == [1, 2, 3, 4]
    assert all(set(c) == {"seed", "score", "hardViolations", "elapsedMs"}
               for c in result["candidates"])
    seated = [g for gs in result["assignment"].values() for g in gs]
    assert len(seated) == len(set(seated)) == 120


def test_prepare_raises_when_guests_missing(repo, sfn):
    event_id, _ = create()
    with pytest.raises(ProblemInvalid, match="^GUESTS_NOT_IMPORTED: "):
        prepare.handler(
            {"eventId": event_id, "runId": "r1", "seeds": [1], "iterations": 10}, None
        )


def test_prepare_raises_for_unknown_event(repo):
    with pytest.raises(ProblemInvalid):
        prepare.handler({"eventId": "nope", "runId": "r1", "seeds": [1], "iterations": 10}, None)


def test_mark_failed_problem_invalid_reads_json_cause(repo, started):
    event_id, execution_input = started
    run_id = execution_input["runId"]
    cause = json.dumps(
        {"errorMessage": "GUESTS_NOT_IMPORTED: Import guests before solving",
         "errorType": "ProblemInvalid"}
    )
    out = mark_failed.handler(
        {**execution_input, "error": {"Error": "ProblemInvalid", "Cause": cause}}, None
    )
    assert out == {"runId": run_id, "status": "FAILED"}
    item = repo.get_solve(event_id, run_id)
    assert item["status"] == "FAILED"
    assert item["finishedAt"]
    assert item["error"] == {
        "code": "PROBLEM_INVALID",
        "message": "GUESTS_NOT_IMPORTED: Import guests before solving",
    }


def test_mark_failed_other_error_raw_cause_cut(repo, started):
    event_id, execution_input = started
    run_id = execution_input["runId"]
    mark_failed.handler(
        {**execution_input, "error": {"Error": "States.TaskFailed", "Cause": "x" * 500}}, None
    )
    err = repo.get_solve(event_id, run_id)["error"]
    assert err["code"] == "SOLVER_FAILED"
    assert err["message"] == "x" * 300


def test_mark_failed_without_error(repo, started):
    event_id, execution_input = started
    mark_failed.handler(execution_input, None)
    err = repo.get_solve(event_id, execution_input["runId"])["error"]
    assert err == {"code": "SOLVER_FAILED", "message": "Unknown error"}
