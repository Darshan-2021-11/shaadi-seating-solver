"""T29: CORS covers every route method; manual plans use the solver's assignment shape."""

import json
import re
from pathlib import Path

from api import get_solve, start_solve
from api.views import solve_view
from fakes import make_http_event
from test_manual_plan import call as mcall
from test_manual_plan import ev, full_assignment, invert  # noqa: F401, F811
from test_pins_rsvp import run_pipeline
from workflow.previous import previous_plan

TEMPLATE = Path(__file__).resolve().parents[1] / "template.yaml"


def _list_under(key):
    m = re.search(rf"^\s+{key}:\n((?:\s+- .*\n)+)", TEMPLATE.read_text(), re.M)
    return {line.split("- ", 1)[1].strip().strip('"') for line in m.group(1).splitlines()}


def test_cors_allow_methods_cover_routes():
    allowed = _list_under("AllowMethods")
    assert {"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"} <= allowed
    used = set(re.findall(r"^\s+Method:\s*(\w+)\s*$", TEMPLATE.read_text(), re.M))
    assert "PUT" in used and used <= allowed, used - allowed
    assert {"content-type", "x-edit-token", "x-view-token"} <= _list_under("AllowHeaders")


def _manual(repo, ev_):
    eid, token = ev_
    a, _ = full_assignment(repo, eid)
    status, body = mcall(start_solve, eid, token, {"manualAssignment": a}, "solves")
    assert status == 201
    return eid, token, a, body["solve"]["runId"]


def test_manual_plan_canonical_and_keep_seats(repo, sfn, ev):  # noqa: F811
    eid, token = ev
    auth = {"x-edit-token": token}
    _, _, solved = run_pipeline(repo, sfn, eid, auth, {})
    plan = {g: t for t, gs in solved["assignment"].items() for g in gs}
    status, body = mcall(start_solve, eid, token, {"manualAssignment": plan}, "solves")
    assert status == 201
    run_id = body["solve"]["runId"]
    assert body["solve"]["result"]["assignment"] == solved["assignment"]
    assert repo.get_solve(eid, run_id)["result"]["assignment"] == solved["assignment"]
    _, _, result = run_pipeline(repo, sfn, eid, auth, {"keepSeatsFrom": run_id})
    assert result["metrics"]["guestsMoved"] <= 5


def test_old_format_manual_item_readable(repo, sfn, ev):  # noqa: F811
    eid, token, a, run_id = _manual(repo, ev)
    item = dict(repo.get_solve(eid, run_id))
    item["result"]["assignment"] = dict(a)  # old guest -> table shape
    repo.update_solve(eid, run_id, {"result": item["result"]})
    view = solve_view(repo.get_solve(eid, run_id), "ap-south-1")
    assert view["result"]["assignment"] == invert(a)
    new = {**item, "runId": "rNEW", "SK": "SOLVE#rNEW", "keepSeatsFrom": run_id}
    repo.put_solve(eid, new)
    keep, plan = previous_plan(repo, eid, "rNEW")
    assert keep == run_id and plan == a
    r = get_solve.handler(
        make_http_event(
            "GET", f"/events/{eid}/solves/{run_id}", {"eventId": eid, "runId": run_id},
            None, {"x-edit-token": token},
        ),
        None,
    )
    assert r["statusCode"] == 200
    assert json.loads(r["body"])["solve"]["result"]["assignment"] == invert(a)
