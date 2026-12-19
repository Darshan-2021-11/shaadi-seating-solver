import json
from pathlib import Path

import pytest

from api.add_constraint import handler
from api.create_event import handler as create_handler
from api.import_guests import handler as import_handler
from fakes import make_http_event

ROOT = Path(__file__).resolve().parents[2]
FIXTURE_CSV = (ROOT / "demo" / "fixtures" / "sharma-verma-wedding.csv").read_text()
HALL = json.loads((ROOT / "demo" / "fixtures" / "hall-demo.json").read_text())


def create(repo):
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
    r = import_handler(ev, None)
    assert r["statusCode"] == 201
    return {g["name"]: g["id"] for g in json.loads(r["body"])["guests"]}


def post(event_id, token, body):
    headers = {"x-edit-token": token} if token else {}
    ev = make_http_event(
        "POST",
        f"/events/{event_id}/constraints",
        path_params={"eventId": event_id},
        body=body,
        headers=headers,
    )
    r = handler(ev, None)
    return r["statusCode"], json.loads(r["body"])


@pytest.fixture
def ready(repo):
    event_id, token = create(repo)
    ids = import_guests(event_id, token)
    return event_id, token, ids


def code(body):
    return body["error"]["code"]


def test_apart_uncles_201_and_reversed_duplicate_409(repo, ready, capsys):
    event_id, token, ids = ready
    capsys.readouterr()
    pair = [ids["Ramesh Mama"], ids["Suresh Mama"]]
    status, body = post(event_id, token, {"kind": "APART", "guestIds": pair})
    assert status == 201
    con = body["constraint"]
    assert set(con) == {"id", "kind", "guestIds", "tableId", "createdAt"}
    assert con["tableId"] is None
    assert con["kind"] == "APART" and con["guestIds"] == sorted(pair)
    assert con["id"].startswith("c_")
    item = repo.items[("EVENT#" + event_id, "CON#" + con["id"])]
    assert item["entity"] == "CONSTRAINT" and item["constraintId"] == con["id"]
    assert isinstance(item["expiresAt"], int)
    logs = [json.loads(x) for x in capsys.readouterr().out.splitlines()]
    added = [x for x in logs if x["event"] == "constraint_added"]
    assert len(added) == 1
    assert added[0]["eventId"] == event_id and added[0]["constraintId"] == con["id"]
    assert added[0]["kind"] == "APART"
    assert "Mama" not in json.dumps(logs)

    status, body = post(event_id, token, {"kind": "APART", "guestIds": pair[::-1]})
    assert status == 409 and code(body) == "DUPLICATE_CONSTRAINT"


def test_together_then_conflicting_apart_422(ready):
    event_id, token, ids = ready
    pair = [ids["Pinky Sharma"], ids["Riya Verma"]]
    assert post(event_id, token, {"kind": "TOGETHER", "guestIds": pair})[0] == 201
    status, body = post(event_id, token, {"kind": "APART", "guestIds": pair})
    assert status == 422 and code(body) == "CONFLICTING_CONSTRAINTS"


def test_unknown_guest_422(ready):
    event_id, token, ids = ready
    status, body = post(event_id, token, {"kind": "APART", "guestIds": ["g001", "g999"]})
    assert status == 422 and code(body) == "UNKNOWN_GUEST"


def test_same_guest_422(ready):
    event_id, token, ids = ready
    status, body = post(event_id, token, {"kind": "APART", "guestIds": ["g001", "g001"]})
    assert status == 422 and code(body) == "SAME_GUEST"


def test_invalid_kind_422(ready):
    event_id, token, ids = ready
    status, body = post(event_id, token, {"kind": "NEAR", "guestIds": ["g001", "g002"]})
    assert status == 422 and code(body) == "INVALID_CONSTRAINT"


def test_bad_guest_ids_shape_422(ready):
    event_id, token, ids = ready
    status, body = post(event_id, token, {"kind": "APART", "guestIds": "g001"})
    assert status == 422 and code(body) == "INVALID_CONSTRAINT"


def test_guests_not_imported_409(repo):
    event_id, token = create(repo)
    status, body = post(event_id, token, {"kind": "APART", "guestIds": ["g001", "g002"]})
    assert status == 409 and code(body) == "GUESTS_NOT_IMPORTED"


def test_no_token_401(ready):
    event_id, token, ids = ready
    status, body = post(event_id, None, {"kind": "APART", "guestIds": ["g001", "g002"]})
    assert status == 401 and code(body) == "UNAUTHORIZED"


def test_unknown_event_404(repo):
    status, body = post("nope", "tok", {"kind": "APART", "guestIds": ["g001", "g002"]})
    assert status == 404 and code(body) == "NOT_FOUND"


def test_meta_constraint_count_incremented(repo, ready):
    event_id, token, ids = ready
    assert repo.get_event_meta(event_id).get("constraintCount", 0) == 0
    uncles = [ids["Ramesh Mama"], ids["Suresh Mama"]]
    friends = [ids["Pinky Sharma"], ids["Riya Verma"]]
    assert post(event_id, token, {"kind": "APART", "guestIds": uncles})[0] == 201
    assert post(event_id, token, {"kind": "TOGETHER", "guestIds": friends})[0] == 201
    assert repo.get_event_meta(event_id)["constraintCount"] == 2
