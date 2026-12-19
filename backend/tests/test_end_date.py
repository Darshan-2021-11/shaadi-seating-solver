import json
from datetime import UTC, datetime, timedelta

import pytest

from api.create_event import handler as create_handler
from api.http import expires_at_for_end_date
from api.update_event import handler as patch_handler
from fakes import make_http_event
from test_add_constraint import HALL, import_guests, post


def today():
    return datetime.now(UTC).date()


def iso(days):
    return (today() + timedelta(days=days)).isoformat()


def create(end_date="__none__"):
    body = dict(HALL)
    if end_date != "__none__":
        body["endDate"] = end_date
    r = create_handler(make_http_event("POST", "/events", body=body), None)
    return r["statusCode"], json.loads(r["body"])


def patch(event_id, token, body):
    headers = {"x-edit-token": token} if token else {}
    ev = make_http_event(
        "PATCH", f"/events/{event_id}", path_params={"eventId": event_id}, body=body,
        headers=headers,
    )
    r = patch_handler(ev, None)
    return r["statusCode"], json.loads(r["body"])


@pytest.mark.parametrize(
    "value",
    [iso(-1), iso(366), "31-12-2026", "2026-13-40", "2026/12/31", 20261231, "", "tomorrow"],
)
def test_create_rejects_bad_end_date(repo, value):
    status, body = create(value)
    assert status == 422 and body["error"]["code"] == "INVALID_EVENT"
    assert repo.items == {}


def test_create_accepts_today_and_365(repo):
    assert create(iso(0))[0] == 201
    assert create(iso(365))[0] == 201


def test_expires_at_is_ist_end_of_day_plus_7_days():
    got = expires_at_for_end_date(datetime(2027, 1, 10).date())
    expect = datetime(2027, 1, 10, 23, 59, 59, tzinfo=UTC) - timedelta(hours=5, minutes=30)
    assert got == int(expect.timestamp()) + 7 * 86400


def test_create_with_end_date_sets_view_and_meta(repo):
    end = iso(10)
    status, body = create(end)
    assert status == 201
    ev = body["event"]
    assert ev["endDate"] == end
    assert ev["expiresAt"] == expires_at_for_end_date(today() + timedelta(days=10))
    meta = repo.items[("EVENT#" + body["eventId"], "META")]
    assert meta["endDate"] == end and meta["expiresAt"] == ev["expiresAt"]


def test_create_without_end_date_30_days(repo):
    _, body = create()
    ev = body["event"]
    assert ev["endDate"] is None
    import time
    assert abs(ev["expiresAt"] - (time.time() + 30 * 86400)) < 60


def test_patch_rewrites_every_item_and_later_writes_follow(repo):
    status, body = create(iso(10))
    event_id, token = body["eventId"], body["editToken"]
    ids = import_guests(event_id, token)
    pair = [ids["Ramesh Mama"], ids["Suresh Mama"]]
    assert post(event_id, token, {"kind": "APART", "guestIds": pair})[0] == 201
    repo.put_solve(event_id, {"PK": "EVENT#" + event_id, "SK": "SOLVE#r1", "runId": "r1",
                              "status": "DONE", "startedAt": "2026-12-19T00:00:00Z",
                              "expiresAt": 1})
    other = create(iso(5))[1]["eventId"]
    other_before = repo.items[("EVENT#" + other, "META")]["expiresAt"]

    new_end = iso(20)
    status, body = patch(event_id, token, {"endDate": new_end})
    new_exp = expires_at_for_end_date(today() + timedelta(days=20))
    assert status == 200
    assert body["event"]["endDate"] == new_end and body["event"]["expiresAt"] == new_exp
    pk = "EVENT#" + event_id
    mine = [(k, v) for k, v in repo.items.items() if k[0] == pk]
    sks = sorted(k[1] for k, _ in mine)
    assert "META" in sks and "GUESTS" in sks and "SOLVE#r1" in sks
    assert sum(s.startswith("CON#") for s in sks) == 1
    assert all(v["expiresAt"] == new_exp for _, v in mine)
    assert repo.items[("EVENT#" + other, "META")]["expiresAt"] == other_before

    # writes after PATCH keep the new expiresAt
    assert post(event_id, token, {"kind": "TOGETHER", "guestIds": [ids["Pinky Sharma"],
                                                                    ids["Riya Verma"]]})[0] == 201
    cons = [v for (p, sk), v in repo.items.items() if p == pk and sk.startswith("CON#")]
    assert len(cons) == 2 and all(c["expiresAt"] == new_exp for c in cons)


def test_patch_401_404_422(repo):
    _, body = create(iso(10))
    event_id, token = body["eventId"], body["editToken"]
    assert patch(event_id, None, {"endDate": iso(11)})[0] == 401
    assert patch(event_id, "wrong", {"endDate": iso(11)})[0] == 401
    status, err = patch("nope", token, {"endDate": iso(11)})
    assert status == 404 and err["error"]["code"] == "NOT_FOUND"
    assert patch(event_id, token, {"endDate": iso(-2)})[0] == 422
    assert patch(event_id, token, {})[0] == 422
    assert patch(event_id, token, {"endDate": None})[0] == 422
