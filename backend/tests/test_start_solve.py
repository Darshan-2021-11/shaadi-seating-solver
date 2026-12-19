import json
import re
from pathlib import Path

import pytest

from api.create_event import handler as create_handler
from api.import_guests import handler as import_handler
from api.start_solve import handler
from fakes import make_http_event

ROOT = Path(__file__).resolve().parents[2]
FIXTURE_CSV = (ROOT / "demo" / "fixtures" / "sharma-verma-wedding.csv").read_text()
HALL = json.loads((ROOT / "demo" / "fixtures" / "hall-demo.json").read_text())
RUN_ID = re.compile(r"^r\d{8}T\d{6}Z-[0-9a-f]{6}$")


def create():
    r = create_handler(make_http_event("POST", "/events", body=HALL), None)
    body = json.loads(r["body"])
    return body["eventId"], body["editToken"]


def import_guests(event_id, token):
    ev = make_http_event(
        "POST",
        f"/events/{event_id}/guests",
        path_params={"eventId": event_id},
        body={"csv": FIXTURE_CSV},
        headers={"x-edit-token": token},
    )
    assert import_handler(ev, None)["statusCode"] == 201


def start(event_id, token):
    headers = {"x-edit-token": token} if token else {}
    ev = make_http_event(
        "POST",
        f"/events/{event_id}/solves",
        path_params={"eventId": event_id},
        body={},
        headers=headers,
    )
    r = handler(ev, None)
    return r["statusCode"], json.loads(r["body"])


@pytest.fixture
def ready(repo):
    event_id, token = create()
    import_guests(event_id, token)
    return event_id, token


def test_202_running_with_execution_arn(repo, sfn, ready):
    event_id, token = ready
    status, body = start(event_id, token)
    assert status == 202
    solve = body["solve"]
    assert solve["status"] == "RUNNING"
    assert len(sfn.calls) == 1
    call = sfn.calls[0]
    run_id = solve["runId"]
    assert RUN_ID.match(run_id)
    assert call["name"] == run_id
    assert call["stateMachineArn"].endswith(":stateMachine:fake-solve")
    assert json.loads(call["input"]) == {
        "eventId": event_id,
        "runId": run_id,
        "seeds": [1, 2, 3, 4],
        "iterations": 20000,
    }
    assert solve["executionArn"].endswith(":" + run_id)
    assert solve["executionArn"] in solve["consoleUrl"]
    assert solve["result"] is None and solve["error"] is None and solve["finishedAt"] is None
    stored = repo.get_solve(event_id, run_id)
    assert stored["status"] == "RUNNING"
    assert stored["executionArn"] == solve["executionArn"]
    assert stored["entity"] == "SOLVE"
    assert isinstance(stored["expiresAt"], int)


def test_409_without_guests(repo, sfn):
    event_id, token = create()
    status, body = start(event_id, token)
    assert status == 409
    assert body["error"]["code"] == "GUESTS_NOT_IMPORTED"
    assert sfn.calls == []


def test_401_without_token(repo, sfn, ready):
    event_id, _ = ready
    status, body = start(event_id, None)
    assert status == 401
    assert body["error"]["code"] == "UNAUTHORIZED"
    status, _ = start(event_id, "wrong-token")
    assert status == 401
    assert sfn.calls == []


def test_404_unknown_event(repo, sfn):
    status, body = start("nope", "tok")
    assert status == 404
    assert body["error"]["code"] == "NOT_FOUND"


def test_500_when_start_fails_and_solve_marked_failed(repo, sfn, ready):
    event_id, token = ready
    sfn.fail = True
    status, body = start(event_id, token)
    assert status == 500
    assert body["error"]["code"] == "SOLVER_START_FAILED"
    solves = [v for (_, sk), v in repo.items.items() if sk.startswith("SOLVE#")]
    assert len(solves) == 1
    assert solves[0]["status"] == "FAILED"
    assert solves[0]["error"]["code"] == "SOLVER_START_FAILED"
    assert solves[0]["finishedAt"]
