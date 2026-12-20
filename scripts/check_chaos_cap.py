"""Live check for the Chaos Cap re-seat (CP-SAT) and the CP-SAT fallback. urllib and boto3 only.

Usage: python scripts/check_chaos_cap.py --stack shaadi-seating-cpsat --region ap-south-1
       [--api-url https://...]  (skips the CloudFormation lookup)

1. Creates the demo event, imports the fixture, runs full solves (counts how often the CP-SAT
   fallback fires; the demo fixture should never need it).
2. Adds 4 late guests (POST .../guests/rsvp), calls POST .../reseat-preview with caps 0, 10, 50
   (prints status, moves, wall time), checks the plan is not overwritten, accepts one preview and
   checks it is the latest solve.
3. Tight hall: manual plan plus a late household of 4. Cap 0 must be proven INFEASIBLE (suggests
   10); cap 10 must move exactly 3.
4. Creates a hall that cannot be seated (two 3-seat tables, three 2-person households) and checks
   the fallback proves it impossible (hardRulesImpossible) while keeping the annealing plan.
5. Deletes the events. Last line: CHECK_CHAOS_CAP PASS or FAIL.
"""

import argparse
import json
import sys
import time
import urllib.request
from pathlib import Path

import boto3

from _http import urlopen_retry

FIXTURES = Path(__file__).resolve().parent.parent / "demo" / "fixtures"
HALL = FIXTURES / "hall-demo.json"
CSV = FIXTURES / "sharma-verma-wedding.csv"
FAMILY = [
    {"name": f"Late Mehta {i}", "household": "Mehta late family", "group": "Groom family"}
    for i in range(1, 5)
]
FULL_SOLVES = 3
SOLVE_TIMEOUT_S = 180


class CheckFail(Exception):
    pass


def request(method: str, url: str, body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    hdrs = {"content-type": "application/json"} if data is not None else {}
    hdrs.update(headers or {})
    req = urllib.request.Request(url, data=data, method=method, headers=hdrs)
    t0 = time.perf_counter()
    for attempt in range(6):  # this host's TLS is flaky: a handshake never applies a write
        try:
            status, raw, _ = urlopen_retry(req)
            break
        except OSError:
            if attempt == 5:
                raise
            time.sleep(3)
    wall = time.perf_counter() - t0
    try:
        parsed = json.loads(raw) if raw else None
    except ValueError:
        parsed = None
    return status, parsed, wall


def expect(cond: bool, detail: str) -> None:
    if not cond:
        raise CheckFail(detail)


def stack_outputs(stack: str, region: str) -> dict:
    cfn = boto3.client("cloudformation", region_name=region)
    outs = cfn.describe_stacks(StackName=stack)["Stacks"][0].get("Outputs", [])
    return {o["OutputKey"]: o["OutputValue"] for o in outs}


def solve_and_wait(base: str, event_id: str, auth: dict, body: dict) -> tuple[str, dict, float]:
    t0 = time.perf_counter()
    status, resp, _ = request("POST", f"{base}/events/{event_id}/solves", body, auth)
    expect(status == 202, f"start solve status {status}")
    run_id = resp["solve"]["runId"]
    deadline = time.time() + SOLVE_TIMEOUT_S
    while time.time() < deadline:
        time.sleep(1.5)
        status, resp, _ = request("GET", f"{base}/events/{event_id}/solves/{run_id}", None, auth)
        expect(status == 200, f"get solve status {status}")
        solve = resp["solve"]
        if solve["status"] == "DONE":
            return run_id, solve["result"], time.perf_counter() - t0
        expect(solve["status"] == "RUNNING", f"solve {solve['status']}: {solve.get('error')}")
    raise CheckFail(f"solve {run_id} not DONE after {SOLVE_TIMEOUT_S} s")


def create_event(base: str, hall: dict) -> tuple[str, dict, dict]:
    status, body, _ = request("POST", base + "/events", hall)
    expect(status == 201, f"create status {status}")
    return body["eventId"], {"x-edit-token": body["editToken"]}, body["event"]


def preview(base: str, event_id: str, auth: dict, cap):
    status, body, wall = request(
        "POST", f"{base}/events/{event_id}/reseat-preview", {"cap": cap}, auth
    )
    expect(status == 200, f"preview cap={cap} status {status}: {body}")
    return body["preview"], wall


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stack", required=True)
    ap.add_argument("--region", required=True)
    ap.add_argument(
        "--api-url", help="skip the CloudFormation lookup (use when boto3 TLS is flaky)"
    )
    args = ap.parse_args()

    check = "stack_outputs"
    base = None
    events: list[tuple[str, dict]] = []
    failed = None
    try:
        base = (args.api_url or stack_outputs(args.stack, args.region)["HttpApiUrl"]).rstrip("/")
        print(f"CHECK {check} PASS api={base}")

        check = "create_and_import"
        eid, auth, _ = create_event(base, json.loads(HALL.read_text()))
        events.append((eid, auth))
        status, body, _ = request(
            "POST", f"{base}/events/{eid}/guests", {"csv": CSV.read_text(encoding="utf-8")}, auth
        )
        expect(status == 201, f"import status {status}")
        print(f"CHECK {check} PASS guests={body['guestCount']}")

        check = "full_solves_fallback_rate"
        fired = 0
        first_run = None
        for i in range(FULL_SOLVES):
            run_id, res, secs = solve_and_wait(base, eid, auth, {})
            expect(res["hardViolations"] == 0, f"hard {res['hardViolations']}")
            if res.get("solver") != "annealing" or "fallbackMs" in res:
                fired += 1
            first_run = run_id
            print(
                f"  solve {i + 1}: solver={res.get('solver')} score={res['score']} "
                f"hard={res['hardViolations']} wall={secs:.1f}s"
            )
        print(f"CHECK {check} PASS fallback_fired={fired}/{FULL_SOLVES}")

        check = "rsvp"
        status, body, _ = request("POST", f"{base}/events/{eid}/guests/rsvp", {"add": FAMILY}, auth)
        expect(status == 200, f"rsvp status {status}")
        new_ids = [g["id"] for g in body["added"]]
        print(f"CHECK {check} PASS added={len(new_ids)}")

        check = "reseat_previews"
        previews = {}
        for cap in (0, 10, 50):
            p, wall = preview(base, eid, auth, cap)
            previews[cap] = p
            print(
                f"  cap={cap}: status={p['status']} moved={p.get('moved')} added={p.get('added')} "
                f"suggestedCap={p.get('suggestedCap')} solver_s={p['seconds']} wall={wall:.2f}s"
            )
            print(f"    {p['message']}")
            if p["solve"]:
                expect(p["solve"]["status"] == "PREVIEW", "preview status")
                expect(p["solve"]["result"]["hardViolations"] == 0, "preview has violations")
                if cap is not None:
                    expect(p["moved"] <= cap, f"cap {cap} exceeded: {p['moved']}")
            else:
                expect(p["status"] in ("INFEASIBLE", "UNKNOWN"), f"no plan, status {p['status']}")
        expect(any(p["solve"] for p in previews.values()), "no cap produced a plan")
        status, body, _ = request("GET", f"{base}/events/{eid}", None, auth)
        expect(body["event"]["latestSolve"]["runId"] == first_run, "preview overwrote the plan")
        print(f"CHECK {check} PASS (plan unchanged by previews)")

        check = "accept"
        chosen = next(p for p in (previews[50], previews[10], previews[0]) if p["solve"])
        pid = chosen["solve"]["runId"]
        status, body, _ = request(
            "POST", f"{base}/events/{eid}/reseat-preview/{pid}/accept", {}, auth
        )
        expect(status == 200, f"accept status {status}: {body}")
        accepted = body["solve"]
        expect(accepted["status"] == "DONE" and accepted["runId"] != first_run, "accepted solve")
        status, body, _ = request("GET", f"{base}/events/{eid}/solves/latest", None, auth)
        expect(status == 200 and body["solve"]["runId"] == accepted["runId"], "latest != accepted")
        status, body, _ = request("GET", f"{base}/events/{eid}", None, auth)
        expect(
            body["event"]["latestSolve"]["runId"] == accepted["runId"], "event latest != accepted"
        )
        seated = {g for gs in accepted["result"]["assignment"].values() for g in gs}
        expect(set(new_ids) <= seated, "late guests not seated")
        status, body, _ = request(
            "POST", f"{base}/events/{eid}/reseat-preview/{pid}/accept", {}, auth
        )
        expect(
            status == 200 and body["solve"]["runId"] == accepted["runId"], "accept not idempotent"
        )
        print(f"CHECK {check} PASS run={accepted['runId']} solver={accepted['result']['solver']}")

        check = "tight_hall_cap_proof"
        tight = {
            "name": "Tight",
            "tables": [
                {"label": "T1", "capacity": 6, "warmth": "neutral", "accessible": True},
                {"label": "T2", "capacity": 6, "warmth": "neutral", "accessible": True},
            ],
        }
        eid3, auth3, ev3 = create_event(base, tight)
        events.append((eid3, auth3))
        t1, t2 = (t["id"] for t in ev3["tables"])
        rows = ["name,household,group,tags"]
        rows += [f"A{i},House A,," for i in range(3)] + [f"B{i},House B,," for i in range(3)]
        rows += [f"C{i},House C,," for i in range(2)]
        status, body, _ = request(
            "POST", f"{base}/events/{eid3}/guests", {"csv": "\n".join(rows)}, auth3
        )
        expect(status == 201, f"import 3 status {status}")
        seat = {g["id"]: (t2 if g["name"].startswith("B") else t1) for g in body["guests"]}
        status, body, _ = request(
            "POST", f"{base}/events/{eid3}/solves", {"manualAssignment": seat}, auth3
        )
        expect(status == 201, f"manual plan status {status}")
        late = [{"name": f"D{i}", "household": "House D"} for i in range(4)]
        status, body, _ = request("POST", f"{base}/events/{eid3}/guests/rsvp", {"add": late}, auth3)
        expect(status == 200, f"rsvp 3 status {status}")
        got = {}
        for cap in (0, 10):
            p, wall = preview(base, eid3, auth3, cap)
            got[cap] = p
            print(
                f"  cap={cap}: status={p['status']} moved={p.get('moved')} "
                f"suggestedCap={p.get('suggestedCap')} solver_s={p['seconds']} wall={wall:.2f}s"
            )
            print(f"    {p['message']}")
        expect(got[0]["status"] == "INFEASIBLE" and got[0]["solve"] is None, "cap 0 not infeasible")
        expect(got[0]["suggestedCap"] == 10, f"suggestedCap {got[0]['suggestedCap']}")
        expect(
            got[10]["status"] in ("OPTIMAL", "FEASIBLE") and got[10]["moved"] == 3, "cap 10 plan"
        )
        expect(got[10]["added"] == 4, "added guests miscounted")
        print(f"CHECK {check} PASS")

        check = "fallback_impossible_hall"
        hall = {
            "name": "Impossible",
            "tables": [
                {"label": "T1", "capacity": 3, "warmth": "neutral", "accessible": True},
                {"label": "T2", "capacity": 3, "warmth": "neutral", "accessible": True},
            ],
        }
        eid2, auth2, _ = create_event(base, hall)
        events.append((eid2, auth2))
        csv = "name,household,group,tags\n" + "\n".join(f"P{i},House{i // 2},G," for i in range(6))
        status, body, _ = request("POST", f"{base}/events/{eid2}/guests", {"csv": csv}, auth2)
        expect(status == 201, f"import 2 status {status}")
        status, body, _ = request("POST", f"{base}/events/{eid2}/solves", {}, auth2)
        if status == 422:
            print(f"CHECK {check} PASS (validation rejected it first: {body['error']['code']})")
        else:
            expect(status == 202, f"start status {status}")
            run_id = body["solve"]["runId"]
            deadline = time.time() + SOLVE_TIMEOUT_S
            t0 = time.perf_counter()
            while time.time() < deadline:
                time.sleep(1.5)
                status, body, _ = request(
                    "GET", f"{base}/events/{eid2}/solves/{run_id}", None, auth2
                )
                if body["solve"]["status"] != "RUNNING":
                    break
            res = body["solve"]["result"]
            print(
                f"  status={body['solve']['status']} hard={res['hardViolations']} "
                f"solver={res.get('solver')} impossible={res.get('hardRulesImpossible')} "
                f"timedOut={res.get('fallbackTimedOut')} "
                f"fallbackMs={res.get('fallbackMs')} "
                f"wall={time.perf_counter() - t0:.1f}s"
            )
            expect(res.get("hardRulesImpossible") is True, "hardRulesImpossible not set")
            expect(res["hardViolations"] > 0 and res["solver"] == "annealing", "plan not kept")
            print(f"CHECK {check} PASS message={res['message']!r}")
    except Exception as exc:  # noqa: BLE001
        failed = f"{check}: {exc}"
    finally:
        for e, a in events:
            status, _, _ = request("DELETE", f"{base}/events/{e}", None, a)
            print(f"CHECK delete_event {'PASS' if status == 200 else 'FAIL ' + str(status)}")
            if status != 200 and failed is None:
                failed = f"delete_event: status {status}"
    if failed:
        print(f"CHECK_CHAOS_CAP FAIL {failed}")
        return 1
    print("CHECK_CHAOS_CAP PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
