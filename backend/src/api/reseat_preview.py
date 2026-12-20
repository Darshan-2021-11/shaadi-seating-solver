"""POST /events/{eventId}/reseat-preview. Late-RSVP re-seat with a Chaos Cap (CP-SAT).

Body `{"cap": 0|10|20|50|null}` (null = Unlimited): the most EXISTING guests allowed to change
tables; guests added since the current plan never count. Runs synchronously (8 s solver limit).
Never overwrites the plan: a found plan is stored as a SOLVE# item with status PREVIEW, which the
user accepts (POST .../reseat-preview/{runId}/accept) or just leaves. Response:
`{"preview": {"status", "cap", "message", "moved", "added", "suggestedCap", "solve", ...}}`
where status is OPTIMAL, FEASIBLE, INFEASIBLE (proof) or UNKNOWN (timed out), and `solve` is the
PREVIEW SolveView (null unless a plan was found).
"""

import secrets
from datetime import UTC, datetime

from api.deps import get_repo
from api.http import (
    ApiError,
    handle_errors,
    item_expires_at,
    json_response,
    parse_json_body,
    path_param,
    require_token,
)
from api.log import log_event
from api.repo import event_pk
from api.views import region, solve_view, tables_assignment
from seating.cpsat import CAP_OPTIONS, TIME_LIMIT_S, ReseatResult, reseat
from seating.scoring import assignment_to_tables
from seating.validate import validate_problem


def cap_label(cap: int | None) -> str:
    return "Unlimited" if cap is None else str(cap)


def message_for(res: ReseatResult) -> str:
    cap = res.cap
    if res.status == "OPTIMAL":
        return f"Best possible plan: {res.moved} existing guests change tables."
    if res.status == "FEASIBLE":
        return (
            f"Best plan found within the {int(TIME_LIMIT_S)} second limit: "
            f"{res.moved} existing guests change tables."
        )
    if res.status == "INFEASIBLE":
        if res.reason:
            return f"No seating can satisfy every rule: {res.reason}."
        if cap is None or res.unlimited_feasible is False:
            return (
                "No seating can satisfy every rule with this hall, even if everyone may move. "
                "Check table sizes, accessible tables and rules."
            )
        text = f"No plan fits with at most {cap} people moving."
        if res.suggested_cap is not None:
            return f"{text} Try {res.suggested_cap}."
        return f"{text} Try Unlimited."
    return (
        f"No plan found within {int(TIME_LIMIT_S)} seconds. "
        "Try a higher number of people allowed to change tables."
    )


@handle_errors("POST /events/{eventId}/reseat-preview")
def handler(event, context):
    event_id = path_param(event, "eventId")
    repo = get_repo()
    meta = repo.get_event_meta(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    require_token(event, meta)
    body = parse_json_body(event)
    if "cap" not in body:
        raise ApiError(400, "BAD_REQUEST", "Field cap is required: 0, 10, 20, 50 or null")
    cap = body["cap"]
    if isinstance(cap, bool) or cap not in CAP_OPTIONS:
        raise ApiError(400, "BAD_REQUEST", "Field cap must be 0, 10, 20, 50 or null (Unlimited)")

    base = repo.get_latest_live_solve(event_id)
    if base is None or base.get("status") != "DONE" or not base.get("result"):
        raise ApiError(409, "NO_PLAN", "Make a seating plan before re-seating.")
    problem = repo.load_problem(event_id)
    if problem is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    validate_problem(problem)
    previous = {
        gid: tid
        for tid, gids in tables_assignment(base["result"]["assignment"]).items()
        for gid in gids
    }

    res = reseat(problem, previous, cap)
    out = {
        "status": res.status,
        "cap": cap,
        "message": message_for(res),
        "seconds": res.seconds,
        "basedOn": base["runId"],
        "suggestedCap": res.suggested_cap,
        "solve": None,
    }
    if res.assignment is not None:
        now = datetime.now(UTC)
        stamp = now.strftime("%Y-%m-%dT%H:%M:%SZ")
        run_id = "r" + now.strftime("%Y%m%dT%H%M%SZ") + "-" + secrets.token_hex(3)
        item = {
            "PK": event_pk(event_id),
            "SK": "SOLVE#" + run_id,
            "entity": "SOLVE",
            "runId": run_id,
            "status": "PREVIEW",
            "source": "reseat",
            "basedOn": base["runId"],
            "cap": cap,
            "reseatStatus": res.status,
            "executionArn": None,
            "startedAt": stamp,
            "finishedAt": stamp,
            "result": {
                "bestSeed": None,
                "source": "reseat",
                "solver": "cpsat",
                "score": res.score,
                "hardViolations": 0,
                "violations": [],
                "assignment": assignment_to_tables(problem, res.assignment),
                "metrics": res.metrics,
                "candidates": [],
            },
            "error": None,
            "expiresAt": item_expires_at(meta),
        }
        repo.put_solve(event_id, item)
        out.update(
            moved=res.moved,
            added=res.added,
            bestFoundWithinTimeLimit=res.status == "FEASIBLE",
            solve=solve_view(item, region()),
        )
    log_event(
        "reseat_preview",
        eventId=event_id,
        cap=cap_label(cap),
        status=res.status,
        moved=res.moved,
        added=res.added,
        suggestedCap=res.suggested_cap,
        seconds=res.seconds,
    )
    return json_response(200, {"preview": out})
