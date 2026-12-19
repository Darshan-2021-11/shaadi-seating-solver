import json
from pathlib import Path

import pytest

from api.add_constraint import handler as add_constraint_handler
from api.create_event import handler as create_handler
from api.delete_constraint import handler as delete_constraint_handler
from api.delete_event import handler as delete_handler
from api.get_event import handler as get_event_handler
from api.get_latest_solve import handler as latest_handler
from api.get_solve import handler as get_solve_handler
from api.import_guests import handler as import_handler
from api.share_event import handler as share_handler
from api.start_solve import handler as start_handler
from fakes import make_http_event
from workflow.previous import previous_plan

ROOT = Path(__file__).resolve().parents[2]
FIXTURE_CSV = (ROOT / "demo" / "fixtures" / "sharma-verma-wedding.csv").read_text()
HALL = json.loads((ROOT / "demo" / "fixtures" / "hall-demo.json").read_text())


def call(handler, method, path, params, body=None, headers=None):
    r = handler(make_http_event(method, path, params, body, headers), None)
    return r["statusCode"], json.loads(r["body"])


@pytest.fixture
def ev(repo, sfn):
    r = create_handler(make_http_event("POST", "/events", body=HALL), None)
    body = json.loads(r["body"])
    eid, auth = body["eventId"], {"x-edit-token": body["editToken"]}
    p = {"eventId": eid}
    gev = make_http_event("POST", f"/events/{eid}/guests", p, {"csv": FIXTURE_CSV}, auth)
    import_handler(gev, None)
    return eid, auth, p


def share(eid, auth):
    status, body = call(share_handler, "POST", f"/events/{eid}/share", {"eventId": eid}, None, auth)
    return status, body


def test_share_201_stores_hash_only(repo, ev):
    eid, auth, _ = ev
    status, body = share(eid, auth)
    assert status == 201 and set(body) == {"viewToken"}
    meta = repo.get_event_meta(eid)
    assert body["viewToken"] not in json.dumps(meta)
    assert len(meta["viewTokenHash"]) == 64


def test_share_requires_edit_token(ev):
    eid, auth, _ = ev
    status, body = share(eid, {})
    assert (status, body["error"]["code"]) == (401, "UNAUTHORIZED")
    _, shared = share(eid, auth)
    status, _ = share(eid, {"x-view-token": shared["viewToken"]})
    assert status == 401
    status, body = share("nope", auth)
    assert status == 404


def test_view_token_reads_event_solve_latest(repo, sfn, ev):
    eid, auth, p = ev
    _, shared = share(eid, auth)
    view = {"x-view-token": shared["viewToken"]}
    status, body = call(get_event_handler, "GET", f"/events/{eid}", p, None, view)
    assert status == 200
    text = json.dumps(body)
    assert "TokenHash" not in text and "editToken" not in text
    status, _ = call(latest_handler, "GET", f"/events/{eid}/solves/latest", p, None, view)
    assert status == 404  # no solve yet
    status, resp = call(start_handler, "POST", f"/events/{eid}/solves", p, {}, auth)
    run_id = resp["solve"]["runId"]
    status, body = call(get_solve_handler, "GET", f"/events/{eid}/solves/{run_id}",
                        {**p, "runId": run_id}, None, view)
    assert status == 200 and body["solve"]["runId"] == run_id
    status, body = call(latest_handler, "GET", f"/events/{eid}/solves/latest", p, None, view)
    assert status == 200 and body["solve"]["runId"] == run_id
    status, body = call(latest_handler, "GET", f"/events/{eid}/solves/latest", p, None,
                        {"x-view-token": "wrong"})
    assert (status, body["error"]["code"]) == (401, "UNAUTHORIZED")
    status, _ = call(latest_handler, "GET", f"/events/{eid}/solves/latest", p, None, auth)
    assert status == 200


def test_view_token_rejected_on_writes(repo, sfn, ev):
    eid, auth, p = ev
    _, shared = share(eid, auth)
    view = {"x-view-token": shared["viewToken"]}
    viewer_as_edit = {"x-edit-token": shared["viewToken"]}
    for h in (view, viewer_as_edit):
        for handler, method, path, params, body in (
            (add_constraint_handler, "POST", f"/events/{eid}/constraints", p,
             {"kind": "APART", "guestIds": ["g001", "g002"]}),
            (import_handler, "POST", f"/events/{eid}/guests", p, {"csv": "name\nA"}),
            (start_handler, "POST", f"/events/{eid}/solves", p, {}),
            (delete_constraint_handler, "DELETE", f"/events/{eid}/constraints/c_x",
             {**p, "constraintId": "c_x"}, None),
            (delete_handler, "DELETE", f"/events/{eid}", p, None),
        ):
            status, resp = call(handler, method, path, params, body, h)
            assert (status, resp["error"]["code"]) == (401, "UNAUTHORIZED"), path
    assert repo.get_event_meta(eid) is not None


def test_new_share_invalidates_old(ev):
    eid, auth, p = ev
    _, first = share(eid, auth)
    _, second = share(eid, auth)
    assert first["viewToken"] != second["viewToken"]
    status, _ = call(get_event_handler, "GET", f"/events/{eid}", p, None,
                     {"x-view-token": first["viewToken"]})
    assert status == 401
    status, _ = call(get_event_handler, "GET", f"/events/{eid}", p, None,
                     {"x-view-token": second["viewToken"]})
    assert status == 200


def test_latest_skips_failed_and_returns_newest(repo, sfn, ev):
    eid, auth, p = ev
    status, resp = call(start_handler, "POST", f"/events/{eid}/solves", p, {}, auth)
    first = resp["solve"]["runId"]
    repo.update_solve(eid, first, {"status": "DONE"})
    status, resp = call(start_handler, "POST", f"/events/{eid}/solves", p, {}, auth)
    second = resp["solve"]["runId"]
    repo.update_solve(eid, second, {"status": "FAILED"})
    status, body = call(latest_handler, "GET", f"/events/{eid}/solves/latest", p, None, auth)
    assert status == 200 and body["solve"]["runId"] == first


def test_worker_uses_own_run_id(repo, sfn, ev):
    eid, auth, p = ev
    older = {"PK": "EVENT#" + eid, "SK": "SOLVE#r2", "runId": "r2", "status": "RUNNING",
             "keepSeatsFrom": "rX"}
    newer = {"PK": "EVENT#" + eid, "SK": "SOLVE#r3", "runId": "r3", "status": "RUNNING"}
    repo.put_solve(eid, older)
    repo.put_solve(eid, newer)
    # r3 has no keepSeatsFrom: with runId the worker must not see r2's (the "newest RUNNING" is r3
    # here, so test the reverse as well)
    assert previous_plan(repo, eid, "r3") == (None, None)
    with pytest.raises(RuntimeError):
        previous_plan(repo, eid, "r2")  # r2's keepSeatsFrom run is unknown
    # fallback without runId reads the newest RUNNING run
    assert previous_plan(repo, eid) == (None, None)


def test_state_machine_passes_run_id_to_workers():
    asl = json.loads((ROOT / "backend" / "statemachine" / "solve.asl.json").read_text())
    sel = asl["States"]["SolveInParallel"]["ItemSelector"]
    assert sel["runId.$"] == "$.runId"
