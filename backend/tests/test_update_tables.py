"""R2 F8: PUT /events/{eventId}/tables, draughty set-warmth, keepSeatsFrom with removed tables."""

import json

import pytest

import api.set_warmth as set_warmth_mod
from api.create_event import handler as create_handler
from api.import_guests import handler as import_handler
from api.update_tables import handler as put_handler
from fakes import make_http_event
from test_pins_rsvp import FIXTURE_CSV, HALL, add_rule, call, run_pipeline
from test_set_warmth import FakeTable


@pytest.fixture
def event(repo, sfn):
    r = create_handler(make_http_event("POST", "/events", body=HALL), None)
    body = json.loads(r["body"])
    return body["eventId"], {"x-edit-token": body["editToken"]}


@pytest.fixture
def imported(event):
    eid, auth = event
    status, body = call(
        import_handler, "POST", f"/events/{eid}/guests", {"eventId": eid},
        {"csv": FIXTURE_CSV}, auth,
    )
    assert status == 201
    return eid, auth, {g["name"]: g["id"] for g in body["guests"]}


def put(event_id, auth, tables):
    return call(
        put_handler, "PUT", f"/events/{event_id}/tables", {"eventId": event_id},
        {"tables": tables}, auth,
    )


def current(repo, event_id):
    return [dict(t) for t in repo.get_event_meta(event_id)["tables"]]


def code(resp):
    return resp["error"]["code"]


def test_keep_add_remove_ids(repo, event):
    eid, auth = event
    rows = current(repo, eid)
    assert rows[-1]["id"] == "t14"
    rows[0]["capacity"] = 12  # keeps t01
    rows = [r for r in rows if r["id"] != "t14"]  # removes t14
    rows.append({"label": "T15", "capacity": 8, "warmth": "warm", "accessible": True})
    status, body = put(eid, auth, rows)
    assert status == 200, body
    tables = body["event"]["tables"]
    assert [t["id"] for t in tables] == [f"t{i:02d}" for i in range(1, 14)] + ["t15"]
    assert tables[0]["capacity"] == 12 and tables[-1]["label"] == "T15"
    assert repo.get_event_meta(eid)["lastTableNum"] == 15


def test_ids_never_reused(repo, event):
    eid, auth = event
    new = {"label": "X1", "capacity": 4, "warmth": "neutral", "accessible": False}
    rows = [r for r in current(repo, eid) if r["id"] != "t14"]
    status, body = put(eid, auth, rows + [new])
    assert status == 200
    assert body["event"]["tables"][-1]["id"] == "t15"  # not t14
    rows = [r for r in current(repo, eid) if r["id"] != "t15"]
    status, body = put(eid, auth, rows + [{**new, "label": "X2"}])
    assert body["event"]["tables"][-1]["id"] == "t16"  # not t15


def test_works_before_import_and_shrinks_to_one(repo, event):
    eid, auth = event
    status, body = put(eid, auth, [{"id": "t03", "label": "A", "capacity": 2,
                                     "warmth": "warm", "accessible": False}])
    assert status == 200 and [t["id"] for t in body["event"]["tables"]] == ["t03"]


def test_auth_and_not_found(repo, event):
    eid, auth = event
    rows = current(repo, eid)
    assert put(eid, {}, rows)[0] == 401
    assert put("nope", auth, rows)[0] == 404
    status, body = put(eid, auth, [])
    assert (status, code(body)) == (422, "INVALID_EVENT")


@pytest.mark.parametrize(
    "mutate",
    [
        lambda rows: rows[0].update(capacity=21),
        lambda rows: rows[0].update(capacity=1),
        lambda rows: rows[1].update(label=rows[0]["label"]),
        lambda rows: rows[0].update(warmth="icy"),
        lambda rows: rows[0].update(id="t99"),
        lambda rows: rows[1].update(id=rows[0]["id"]),
        lambda rows: rows.extend(
            {"label": f"N{i}", "capacity": 20, "warmth": "warm", "accessible": False}
            for i in range(14)
        ),  # more than 400 seats
    ],
)
def test_create_rules_apply(repo, event, mutate):
    eid, auth = event
    rows = current(repo, eid)
    mutate(rows)
    status, body = put(eid, auth, rows)
    assert (status, code(body)) == (422, "INVALID_EVENT")
    assert len(repo.get_event_meta(eid)["tables"]) == 14


def test_not_enough_seats(repo, imported):
    eid, auth, _ = imported
    rows = current(repo, eid)
    for r in rows[:8]:
        r["capacity"] = 4  # 8*4 + 6*10 = 92 < 120 guests
    status, body = put(eid, auth, rows)
    assert (status, code(body)) == (422, "NOT_ENOUGH_SEATS")
    assert repo.get_event_meta(eid)["tables"][0]["capacity"] == 10


def test_not_enough_accessible_seats(repo, imported):
    eid, auth, _ = imported
    rows = current(repo, eid)
    for r in rows:
        r["accessible"] = False
    status, body = put(eid, auth, rows)
    assert (status, code(body)) == (422, "NOT_ENOUGH_ACCESSIBLE_SEATS")


def test_removed_table_with_pin(repo, imported):
    eid, auth, ids = imported
    assert add_rule(eid, auth, {"kind": "PIN", "guestIds": [ids["Omprakash Bhardwaj"]],
                                "tableId": "t05"})[0] == 201
    rows = [r for r in current(repo, eid) if r["id"] != "t05"]
    status, body = put(eid, auth, rows)
    assert (status, code(body)) == (422, "CONFLICTING_CONSTRAINTS")
    assert "Omprakash Bhardwaj" in body["error"]["message"]
    assert len(repo.get_event_meta(eid)["tables"]) == 14


def test_pinned_household_must_fit(repo, imported):
    eid, auth, ids = imported
    add_rule(eid, auth, {"kind": "PIN", "guestIds": [ids["Omprakash Bhardwaj"]],
                         "tableId": "t05"})
    rows = current(repo, eid)
    rows[4]["capacity"] = 2  # the Bhardwaj household has 5 members
    status, body = put(eid, auth, rows)
    assert status == 422 and code(body) == "INVALID_CONSTRAINT"


def test_pinned_elder_not_draughty(repo, imported):
    eid, auth, ids = imported
    add_rule(eid, auth, {"kind": "PIN", "guestIds": [ids["Omprakash Bhardwaj"]],
                         "tableId": "t05"})
    rows = current(repo, eid)
    rows[4]["warmth"] = "draughty"
    status, body = put(eid, auth, rows)
    assert status == 422 and code(body) == "INVALID_CONSTRAINT"


def test_pinned_wheelchair_needs_accessible(repo, imported):
    eid, auth, ids = imported
    add_rule(eid, auth, {"kind": "PIN", "guestIds": [ids["Kamla Devi (Dadi)"]],
                         "tableId": "t03"})
    rows = current(repo, eid)
    rows[2]["accessible"] = False  # t04 is still accessible, so seats are fine
    status, body = put(eid, auth, rows)
    assert status == 422 and code(body) == "INVALID_CONSTRAINT"


def test_race_returns_409(repo, event):
    eid, auth = event
    rows = current(repo, eid)
    rows[0]["capacity"] = 11
    real = repo.get_event_items

    def racing(event_id):
        out = real(event_id)
        repo.items[("EVENT#" + event_id, "META")]["tables"][1]["warmth"] = "neutral"
        return out

    repo.get_event_items = racing
    status, body = put(eid, auth, rows)
    assert (status, code(body)) == (409, "CONFLICT")
    assert repo.get_event_meta(eid)["tables"][0]["capacity"] == 10


# ---------------------------------------------------------------- set-warmth draughty


def warmth(repo, eid, auth, tid, value):
    repo.table = FakeTable(repo)
    return call(
        set_warmth_mod.handler, "POST", f"/events/{eid}/tables/{tid}/warmth",
        {"eventId": eid, "tableId": tid}, {"warmth": value}, auth,
    )


def test_draughty_with_pinned_elder_422(repo, imported):
    eid, auth, ids = imported
    add_rule(eid, auth, {"kind": "PIN", "guestIds": [ids["Omprakash Bhardwaj"]],
                         "tableId": "t05"})
    status, body = warmth(repo, eid, auth, "t05", "draughty")
    assert (status, code(body)) == (422, "CONFLICTING_CONSTRAINTS")
    assert repo.get_event_meta(eid)["tables"][4]["warmth"] == "neutral"
    # another table, and a draughty table turned neutral, still work
    assert warmth(repo, eid, auth, "t06", "draughty")[0] == 200
    assert warmth(repo, eid, auth, "t12", "neutral")[0] == 200


# ---------------------------------------------------------------- keepSeatsFrom


def test_keep_seats_with_removed_table(repo, sfn, imported):
    eid, auth, _ = imported
    first_id, _, first = run_pipeline(repo, sfn, eid, auth, {})
    assignment = first["assignment"]
    assert first["hardViolations"] == 0
    removed = next(t for t, gs in sorted(assignment.items()) if gs)
    displaced = len(assignment[removed])
    rows = [r for r in current(repo, eid) if r["id"] != removed]
    status, body = put(eid, auth, rows)
    assert status == 200, body
    _, _, second = run_pipeline(repo, sfn, eid, auth, {"keepSeatsFrom": first_id})
    assert second["hardViolations"] == 0
    assert removed not in second["assignment"]
    assert second["metrics"]["guestsMoved"] >= displaced
    assert second["metrics"]["guestsAdded"] == 0
    assert sum(len(g) for g in second["assignment"].values()) == 120
