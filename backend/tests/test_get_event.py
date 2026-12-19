import json

from api import create_event, get_event
from fakes import make_http_event


def create(repo):
    tables = [{"label": "T1", "capacity": 10, "warmth": "warm", "accessible": False}]
    r = create_event.handler(
        make_http_event("POST", "/events", body={"name": "W", "tables": tables}), None
    )
    body = json.loads(r["body"])
    return body["eventId"], body["editToken"]


def get(event_id, token=None):
    headers = {"x-edit-token": token} if token is not None else None
    ev = make_http_event(
        "GET", f"/events/{event_id}", path_params={"eventId": event_id}, headers=headers
    )
    r = get_event.handler(ev, None)
    return r["statusCode"], json.loads(r["body"])


def test_get_200(repo):
    eid, token = create(repo)
    status, body = get(eid, token)
    assert status == 200
    assert body["event"]["eventId"] == eid
    assert body["event"]["latestSolve"] is None
    assert len(body["event"]["tables"]) == 1


def test_get_without_token_401(repo):
    eid, _ = create(repo)
    status, body = get(eid)
    assert status == 401 and body["error"]["code"] == "UNAUTHORIZED"


def test_get_wrong_token_401(repo):
    eid, _ = create(repo)
    status, body = get(eid, "not-the-token")
    assert status == 401 and body["error"]["code"] == "UNAUTHORIZED"


def test_get_unknown_404(repo):
    status, body = get("doesnotexist", "anything")
    assert status == 404 and body["error"]["code"] == "NOT_FOUND"
