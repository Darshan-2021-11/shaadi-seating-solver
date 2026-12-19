import json
import re

from api.create_event import handler
from api.http import hash_token
from fakes import make_http_event

TABLES = [
    {"label": "T1", "capacity": 10, "warmth": "warm", "accessible": False},
    {"label": "T2", "capacity": 8, "warmth": "neutral", "accessible": True},
    {"label": "T3", "capacity": 6, "warmth": "draughty", "accessible": False},
]

EVENT_KEYS = {
    "eventId", "name", "createdAt", "tables", "guests", "guestSummary", "constraints",
    "latestSolve", "endDate", "expiresAt",
}


def call(body=None, raw_body=None):
    r = handler(make_http_event("POST", "/events", body=body, raw_body=raw_body), None)
    return r["statusCode"], json.loads(r["body"])


def test_create_201_shape(repo):
    status, body = call({"name": "  Sharma-Verma Wedding ", "tables": TABLES})
    assert status == 201
    assert set(body) == {"eventId", "editToken", "event"}
    ev = body["event"]
    assert set(ev) == EVENT_KEYS
    assert ev["eventId"] == body["eventId"]
    assert ev["name"] == "Sharma-Verma Wedding"
    assert ev["guests"] == [] and ev["guestSummary"] is None
    assert ev["constraints"] == [] and ev["latestSolve"] is None
    assert re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", ev["createdAt"])


def test_table_ids_assigned(repo):
    _, body = call({"name": "W", "tables": TABLES})
    assert [t["id"] for t in body["event"]["tables"]] == ["t01", "t02", "t03"]
    assert body["event"]["tables"][1] == {
        "id": "t02", "label": "T2", "capacity": 8, "warmth": "neutral", "accessible": True,
    }


def test_meta_stores_hash_not_token(repo):
    _, body = call({"name": "W", "tables": TABLES})
    meta = repo.get_event_meta(body["eventId"])
    assert meta["PK"] == "EVENT#" + body["eventId"] and meta["SK"] == "META"
    assert meta["editTokenHash"] == hash_token(body["editToken"])
    assert body["editToken"] not in json.dumps(meta)
    assert meta["guestCount"] == 0 and meta["constraintCount"] == 0
    assert isinstance(meta["expiresAt"], int)


def test_capacity_1_is_422(repo):
    bad = [{"label": "T1", "capacity": 1, "warmth": "warm", "accessible": False}]
    status, body = call({"name": "W", "tables": bad})
    assert status == 422
    assert body["error"]["code"] == "INVALID_EVENT"
    assert repo.items == {}


def test_bad_json_is_400(repo):
    status, body = call(raw_body="{not json")
    assert status == 400
    assert body == {"error": {"code": "BAD_REQUEST", "message": body["error"]["message"]}}
    assert set(body["error"]) == {"code", "message"}
    assert isinstance(body["error"]["message"], str) and body["error"]["message"]


def _tables(capacities):
    return [
        {"label": f"T{i + 1}", "capacity": c, "warmth": "neutral", "accessible": False}
        for i, c in enumerate(capacities)
    ]


def test_table_count_not_capped_201(repo):
    status, body = call({"name": "W", "tables": _tables([2] * 61)})
    assert status == 201
    assert len(body["event"]["tables"]) == 61


def test_total_seats_401_is_422(repo):
    status, body = call({"name": "W", "tables": _tables([20] * 19 + [19, 2])})
    assert status == 422
    assert body["error"]["code"] == "INVALID_EVENT"
    assert "total seats" in body["error"]["message"]
    assert "400" in body["error"]["message"]


def test_total_seats_exactly_400_is_201(repo):
    status, body = call({"name": "W", "tables": _tables([20] * 20)})
    assert status == 201
    assert sum(t["capacity"] for t in body["event"]["tables"]) == 400
