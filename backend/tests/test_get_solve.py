import json
from pathlib import Path

import pytest

from api.create_event import handler as create_handler
from api.get_solve import handler
from api.import_guests import handler as import_handler
from api.start_solve import handler as start_handler
from fakes import make_http_event

ROOT = Path(__file__).resolve().parents[2]
FIXTURE_CSV = (ROOT / "demo" / "fixtures" / "sharma-verma-wedding.csv").read_text()
HALL = json.loads((ROOT / "demo" / "fixtures" / "hall-demo.json").read_text())


@pytest.fixture
def started(repo, sfn):
    r = create_handler(make_http_event("POST", "/events", body=HALL), None)
    body = json.loads(r["body"])
    event_id, token = body["eventId"], body["editToken"]
    auth = {"x-edit-token": token}
    params = {"eventId": event_id}
    import_handler(
        make_http_event("POST", f"/events/{event_id}/guests", params, {"csv": FIXTURE_CSV}, auth),
        None,
    )
    r = start_handler(make_http_event("POST", f"/events/{event_id}/solves", params, {}, auth), None)
    assert r["statusCode"] == 202
    return event_id, token, json.loads(r["body"])["solve"]["runId"]


def get(event_id, run_id, token):
    headers = {"x-edit-token": token} if token else {}
    ev = make_http_event(
        "GET",
        f"/events/{event_id}/solves/{run_id}",
        path_params={"eventId": event_id, "runId": run_id},
        headers=headers,
    )
    r = handler(ev, None)
    return r["statusCode"], json.loads(r["body"])


def test_200_existing_run(started):
    event_id, token, run_id = started
    status, body = get(event_id, run_id, token)
    assert status == 200
    solve = body["solve"]
    assert solve["runId"] == run_id
    assert solve["status"] == "RUNNING"
    assert solve["executionArn"]
    assert solve["executionArn"] in solve["consoleUrl"]
    assert solve["consoleUrl"].startswith("https://ap-south-1.console.aws.amazon.com/states/")
    assert set(solve) == {
        "runId", "status", "startedAt", "finishedAt", "executionArn", "consoleUrl", "result",
        "error",
    }


def test_404_unknown_run(started):
    event_id, token, _ = started
    status, body = get(event_id, "r20000101T000000Z-000000", token)
    assert status == 404
    assert body["error"]["code"] == "NOT_FOUND"


def test_401_without_token(started):
    event_id, _, run_id = started
    status, body = get(event_id, run_id, None)
    assert status == 401
    assert body["error"]["code"] == "UNAUTHORIZED"
