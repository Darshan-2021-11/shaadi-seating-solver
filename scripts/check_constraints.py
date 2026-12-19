"""Live check for keep-apart / keep-together rules (T04b, AC-S4). Uses urllib and boto3 only.

Usage: python scripts/check_constraints.py --stack shaadi-seating-sandbox --region ap-south-1
"""

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import boto3

FIXTURES = Path(__file__).resolve().parent.parent / "demo" / "fixtures"
HALL = FIXTURES / "hall-demo.json"
CSV = FIXTURES / "sharma-verma-wedding.csv"
NAMES = ("Ramesh Mama", "Suresh Mama", "Pinky Sharma", "Riya Verma")


class CheckFail(Exception):
    pass


def request(method: str, url: str, body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    hdrs = {"content-type": "application/json"} if data is not None else {}
    hdrs.update(headers or {})
    req = urllib.request.Request(url, data=data, method=method, headers=hdrs)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            status, raw = resp.status, resp.read()
    except urllib.error.HTTPError as exc:
        status, raw = exc.code, exc.read()
    try:
        parsed = json.loads(raw) if raw else None
    except ValueError:
        parsed = None
    return status, parsed


def expect(cond: bool, detail: str) -> None:
    if not cond:
        raise CheckFail(detail)


def stack_outputs(stack: str, region: str) -> dict:
    cfn = boto3.client("cloudformation", region_name=region)
    outs = cfn.describe_stacks(StackName=stack)["Stacks"][0].get("Outputs", [])
    return {o["OutputKey"]: o["OutputValue"] for o in outs}


def error_code(body) -> str | None:
    return ((body or {}).get("error") or {}).get("code")


def count_log_lines(logs, group: str, event_id: str, start_ms: int) -> int:
    n = 0
    kwargs = {
        "logGroupName": group,
        "filterPattern": '"constraint_added"',
        "startTime": start_ms,
    }
    while True:
        resp = logs.filter_log_events(**kwargs)
        n += sum(1 for e in resp.get("events", []) if event_id in e.get("message", ""))
        token = resp.get("nextToken")
        if not token:
            return n
        kwargs["nextToken"] = token


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stack", required=True)
    ap.add_argument("--region", required=True)
    args = ap.parse_args()

    start_ms = int(time.time() * 1000) - 60_000
    check = "stack_outputs"
    try:
        outs = stack_outputs(args.stack, args.region)
        base = outs["HttpApiUrl"].rstrip("/")
        print(f"CHECK {check} PASS")

        check = "create_event"
        status, body = request("POST", base + "/events", body=json.loads(HALL.read_text()))
        expect(status == 201, f"status {status}, code {error_code(body)}")
        event_id, token = body["eventId"], body["editToken"]
        auth = {"x-edit-token": token}
        con_url = f"{base}/events/{event_id}/constraints"
        print(f"CHECK {check} PASS")

        def add(kind, a, b):
            return request("POST", con_url, body={"kind": kind, "guestIds": [a, b]}, headers=auth)

        check = "before_import_409"
        status, body = add("APART", "g001", "g002")
        expect(status == 409, f"status {status}")
        expect(error_code(body) == "GUESTS_NOT_IMPORTED", f"code {error_code(body)}")
        print(f"CHECK {check} PASS")

        check = "import_201"
        status, body = request("POST", f"{base}/events/{event_id}/guests",
                               body={"csv": CSV.read_text(encoding="utf-8")}, headers=auth)
        expect(status == 201, f"status {status}, code {error_code(body)}")
        ids: dict[str, str] = {}
        for g in body.get("guests", []):
            if g.get("name") in NAMES:
                expect(g["name"] not in ids, f"duplicate guest name {g['name']!r}")
                ids[g["name"]] = g["id"]
        missing = [n for n in NAMES if n not in ids]
        expect(not missing, f"guests not found: {missing}")
        print(f"CHECK {check} PASS")

        uncles = (ids["Ramesh Mama"], ids["Suresh Mama"])
        friends = (ids["Pinky Sharma"], ids["Riya Verma"])

        check = "apart_201"
        status, body = add("APART", *uncles)
        expect(status == 201, f"status {status}, code {error_code(body)}")
        expect((body.get("constraint") or {}).get("kind") == "APART", f"body {body}")
        print(f"CHECK {check} PASS")

        check = "duplicate_409"
        status, body = add("APART", *uncles)
        expect(status == 409, f"status {status}")
        expect(error_code(body) == "DUPLICATE_CONSTRAINT", f"code {error_code(body)}")
        print(f"CHECK {check} PASS")

        check = "together_201"
        status, body = add("TOGETHER", *friends)
        expect(status == 201, f"status {status}, code {error_code(body)}")
        print(f"CHECK {check} PASS")

        check = "conflicting_422"
        status, body = add("APART", *friends)
        expect(status == 422, f"status {status}")
        expect(error_code(body) == "CONFLICTING_CONSTRAINTS", f"code {error_code(body)}")
        print(f"CHECK {check} PASS")

        check = "get_event"
        status, body = request("GET", f"{base}/events/{event_id}", headers=auth)
        expect(status == 200, f"status {status}, code {error_code(body)}")
        cons = (body.get("event") or {}).get("constraints") or []
        expect(len(cons) == 2, f"{len(cons)} constraints")
        kinds = sorted(c["kind"] for c in cons)
        expect(kinds == ["APART", "TOGETHER"], f"kinds {kinds}")
        print(f"CHECK {check} PASS")

        check = "cloudwatch_logs"
        logs = boto3.client("logs", region_name=args.region)
        group = f"/aws/lambda/{args.stack}-add-constraint"
        deadline = time.time() + 90
        n = 0
        while True:
            n = count_log_lines(logs, group, event_id, start_ms)
            if n >= 2 or time.time() >= deadline:
                break
            time.sleep(5)
        expect(n >= 2, f"{n} constraint_added lines for this event in {group} after 90 s")
        print(f"CHECK {check} PASS")
    except Exception as exc:  # noqa: BLE001
        print(f"CHECK_CONSTRAINTS FAIL: {check}: {exc}")
        return 1
    print("CHECK_CONSTRAINTS PASS constraints=2 log_lines>=2")
    return 0


if __name__ == "__main__":
    sys.exit(main())
