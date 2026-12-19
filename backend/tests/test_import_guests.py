import json
from pathlib import Path

from api.create_event import handler as create_handler
from api.import_guests import handler
from fakes import make_http_event

ROOT = Path(__file__).resolve().parents[2]
FIXTURE_CSV = (ROOT / "demo" / "fixtures" / "sharma-verma-wedding.csv").read_text()
HALL = json.loads((ROOT / "demo" / "fixtures" / "hall-demo.json").read_text())


def create(repo, hall=None):
    r = create_handler(make_http_event("POST", "/events", body=hall or HALL), None)
    body = json.loads(r["body"])
    return body["eventId"], body["editToken"]


def post(event_id, token=None, body=None, raw_body=None):
    headers = {"x-edit-token": token} if token else {}
    ev = make_http_event(
        "POST",
        f"/events/{event_id}/guests",
        path_params={"eventId": event_id},
        body=body,
        headers=headers,
        raw_body=raw_body,
    )
    r = handler(ev, None)
    return r["statusCode"], json.loads(r["body"])


def test_fixture_import_201(repo, capsys):
    event_id, token = create(repo)
    capsys.readouterr()
    status, body = post(event_id, token, {"csv": FIXTURE_CSV})
    assert status == 201
    assert body["guestCount"] == 120
    assert body["summary"] == {
        "guests": 120, "households": 40, "groups": 6, "elders": 14, "wheelchair": 2,
    }
    assert len(body["guests"]) == 120
    assert body["guests"][0]["id"] == "g001"
    assert set(body["guests"][0]) == {"id", "name", "household", "group", "tags"}
    item = repo.items[("EVENT#" + event_id, "GUESTS")]
    assert item["entity"] == "GUEST_LIST" and len(item["guests"]) == 120
    assert "csv" not in item
    assert repo.get_event_meta(event_id)["guestCount"] == 120
    logs = [json.loads(line) for line in capsys.readouterr().out.splitlines()]
    imported = [x for x in logs if x["event"] == "guests_imported"]
    assert imported == [imported[0]]
    assert imported[0]["guests"] == 120 and imported[0]["households"] == 40
    assert "Kamla" not in json.dumps(logs)


def test_second_import_409(repo):
    event_id, token = create(repo)
    assert post(event_id, token, {"csv": FIXTURE_CSV})[0] == 201
    status, body = post(event_id, token, {"csv": FIXTURE_CSV})
    assert status == 409
    assert body["error"]["code"] == "GUESTS_ALREADY_IMPORTED"


def test_bad_tag_422(repo):
    event_id, token = create(repo)
    status, body = post(event_id, token, {"csv": "name,tags\nA,elder\nB,vip\n"})
    assert status == 422
    assert body["error"]["code"] == "CSV_BAD_ROW"
    assert ("EVENT#" + event_id, "GUESTS") not in repo.items


def test_not_enough_seats_422(repo):
    hall = {
        "name": "Small",
        "tables": [
            {"label": "T1", "capacity": 10, "warmth": "warm", "accessible": False},
            {"label": "T2", "capacity": 10, "warmth": "neutral", "accessible": False},
        ],
    }
    event_id, token = create(repo, hall)
    csv = "name\n" + "".join(f"Guest {i}\n" for i in range(30))
    status, body = post(event_id, token, {"csv": csv})
    assert status == 422
    assert body["error"]["code"] == "NOT_ENOUGH_SEATS"
    assert repo.get_event_meta(event_id)["guestCount"] == 0


def test_missing_csv_400(repo):
    event_id, token = create(repo)
    status, body = post(event_id, token, {"other": 1})
    assert status == 400 and body["error"]["code"] == "BAD_REQUEST"
    status, body = post(event_id, token, {"csv": ""})
    assert status == 400 and body["error"]["code"] == "BAD_REQUEST"


def test_no_token_401(repo):
    event_id, _ = create(repo)
    status, body = post(event_id, None, {"csv": FIXTURE_CSV})
    assert status == 401 and body["error"]["code"] == "UNAUTHORIZED"


def test_unknown_event_404(repo):
    status, body = post("doesnotexist", "tok", {"csv": FIXTURE_CSV})
    assert status == 404 and body["error"]["code"] == "NOT_FOUND"


def test_body_too_large_413(repo):
    event_id, token = create(repo)
    status, body = post(event_id, token, {"csv": "name\n" + "x" * 200_001})
    assert status == 413 and body["error"]["code"] == "PAYLOAD_TOO_LARGE"


def test_meta_guest_count(repo):
    event_id, token = create(repo)
    assert repo.get_event_meta(event_id)["guestCount"] == 0
    post(event_id, token, {"csv": FIXTURE_CSV})
    assert repo.get_event_meta(event_id)["guestCount"] == 120
