"""Live check for evaluate and manual plan save (T21a, R2 F6). Uses urllib and boto3 only.

Usage: python scripts/check_manual.py --stack shaadi-seating-sandbox --region ap-south-1
"""

import argparse
import json
import sys
import time
import urllib.request
from pathlib import Path

import boto3

from demo_e2e import urlopen_retry

FIXTURES = Path(__file__).resolve().parent.parent / "demo" / "fixtures"
HALL = FIXTURES / "hall-demo.json"
CSV = FIXTURES / "sharma-verma-wedding.csv"


class CheckFail(Exception):
    pass


def request(method: str, url: str, body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    hdrs = {"content-type": "application/json"} if data is not None else {}
    hdrs.update(headers or {})
    req = urllib.request.Request(url, data=data, method=method, headers=hdrs)
    status, raw, _ = urlopen_retry(req)
    try:
        parsed = json.loads(raw) if raw else None
    except ValueError:
        parsed = None
    return status, parsed


def expect(cond: bool, detail: str) -> None:
    if not cond:
        raise CheckFail(detail)


def error_code(body) -> str | None:
    return ((body or {}).get("error") or {}).get("code")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stack", required=True)
    ap.add_argument("--region", required=True)
    args = ap.parse_args()

    check = "stack_outputs"
    event_id = None
    base = ""
    auth: dict = {}
    try:
        cfn = boto3.client("cloudformation", region_name=args.region)
        outs = cfn.describe_stacks(StackName=args.stack)["Stacks"][0].get("Outputs", [])
        base = {o["OutputKey"]: o["OutputValue"] for o in outs}["HttpApiUrl"].rstrip("/")
        print(f"CHECK {check} PASS")

        check = "create_and_import"
        status, body = request("POST", base + "/events", body=json.loads(HALL.read_text()))
        expect(status == 201, f"status {status}, code {error_code(body)}")
        event_id, token = body["eventId"], body["editToken"]
        auth = {"x-edit-token": token}
        ev_url = f"{base}/events/{event_id}"
        status, body = request(
            "POST", ev_url + "/guests", body={"csv": CSV.read_text(encoding="utf-8")}, headers=auth
        )
        expect(status == 201, f"import status {status}, code {error_code(body)}")
        print(f"CHECK {check} PASS")

        check = "solve"
        status, body = request("POST", ev_url + "/solves", body={}, headers=auth)
        expect(status == 202, f"status {status}, code {error_code(body)}")
        run_id = body["solve"]["runId"]
        deadline = time.time() + 120
        solve = body["solve"]
        while solve["status"] == "RUNNING" and time.time() < deadline:
            time.sleep(3)
            status, body = request("GET", f"{ev_url}/solves/{run_id}", headers=auth)
            expect(status == 200, f"poll status {status}")
            solve = body["solve"]
        expect(solve["status"] == "DONE", f"solve ended {solve['status']}")
        result = solve["result"]
        # the solve result is {tableId: [guest]}; evaluate and save take {guestId: tableId}
        by_guest = {
            (g["id"] if isinstance(g, dict) else g): t
            for t, gs in result["assignment"].items()
            for g in gs
        }
        print(f"CHECK {check} PASS")

        check = "evaluate_own_assignment"
        status, ev = request(
            "POST", ev_url + "/evaluate", body={"assignment": by_guest}, headers=auth
        )
        expect(status == 200, f"status {status}, code {error_code(ev)}")
        expect(ev["score"] == result["score"], f"score {ev['score']} != {result['score']}")
        print(f"CHECK {check} PASS")

        check = "evaluate_moved_guest"
        moved = dict(by_guest)
        gid = sorted(moved)[0]
        tables = sorted({t for t in moved.values()})
        moved[gid] = next(t for t in tables if t != moved[gid])
        status, ev2 = request(
            "POST", ev_url + "/evaluate", body={"assignment": moved}, headers=auth
        )
        expect(status == 200, f"status {status}, code {error_code(ev2)}")
        expect(set(ev2) == {"metrics", "score", "violations"}, f"keys {sorted(ev2)}")
        print(f"CHECK {check} PASS")

        check = "evaluate_partial_422"
        partial = dict(list(moved.items())[1:])
        status, body = request(
            "POST", ev_url + "/evaluate", body={"assignment": partial}, headers=auth
        )
        expect(status == 422 and error_code(body) == "INVALID_ASSIGNMENT", f"{status} {body}")
        print(f"CHECK {check} PASS")

        check = "evaluate_401"
        status, _ = request("POST", ev_url + "/evaluate", body={"assignment": moved})
        expect(status == 401, f"status {status}")
        print(f"CHECK {check} PASS")

        check = "save_manual"
        status, body = request(
            "POST", ev_url + "/solves", body={"manualAssignment": moved}, headers=auth
        )
        expect(status == 201, f"status {status}, code {error_code(body)}")
        saved = body["solve"]
        expect(saved["status"] == "DONE", f"status {saved['status']}")
        expect(saved["result"]["score"] == ev2["score"], "saved score differs from evaluate")
        expect(saved["result"].get("source") == "manual", "result.source is not manual")
        print(f"CHECK {check} PASS")

        check = "latest_is_manual"
        status, body = request("GET", ev_url, headers=auth)
        expect(status == 200, f"status {status}")
        latest = body["event"]["latestSolve"]
        expect(latest["runId"] == saved["runId"], "event latestSolve is not the manual plan")
        expect(latest["result"].get("source") == "manual", "latest source is not manual")
        status, body = request("GET", ev_url + "/solves/latest", headers=auth)
        if status == 200:  # route exists once T19a is deployed
            expect(body["solve"]["runId"] == saved["runId"], "solves/latest is not the manual plan")
        print(f"CHECK {check} PASS")

        check = "delete"
        status, _ = request("DELETE", ev_url, headers=auth)
        expect(status == 200, f"status {status}")
        event_id = None
        print(f"CHECK {check} PASS")
    except Exception as exc:  # noqa: BLE001
        print(f"CHECK_MANUAL FAIL: {check}: {exc}")
        if event_id:
            request("DELETE", f"{base}/events/{event_id}", headers=auth)
        return 1
    print("CHECK_MANUAL PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
