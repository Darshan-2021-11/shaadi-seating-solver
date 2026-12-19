"""Live check for R2 F8 (edit the hall after creation, T27a). urllib only; not run by CI.

Usage: python scripts/check_hall_edit.py --stack shaadi-seating-sandbox --region ap-south-1 \
    --csv demo/fixtures/sharma-verma-wedding.csv --hall demo/fixtures/hall-demo.json

Creates an event, imports the fixture, solves, then edits the hall: adds a table, changes a
capacity, sets T12 to neutral and T5 to draughty, removes an empty table, re-seats with
keepSeatsFrom, expects 0 hard violations, deletes the event. Last line: CHECK_HALL_EDIT PASS.
Never prints guest names or tokens.
"""

import argparse
import json
import sys
import time
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from demo_e2e import urlopen_retry  # noqa: E402


def api(method, url, body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    hdrs = {"content-type": "application/json"} if data is not None else {}
    hdrs.update(headers or {})
    req = urllib.request.Request(url, data=data, method=method, headers=hdrs)
    status, raw, _ = urlopen_retry(req)
    return status, (json.loads(raw) if raw else None)


def expect(cond, detail):
    if not cond:
        raise AssertionError(detail)


def stack_url(stack, region):
    import boto3

    outs = boto3.client("cloudformation", region_name=region).describe_stacks(
        StackName=stack
    )["Stacks"][0]["Outputs"]
    return next(o["OutputValue"] for o in outs if o["OutputKey"] == "HttpApiUrl").rstrip("/")


def solve(base, eid, auth, body):
    status, resp = api("POST", f"{base}/events/{eid}/solves", body, auth)
    expect(status == 202, f"solve start {status} {resp}")
    run = resp["solve"]
    t0 = time.monotonic()
    while run["status"] == "RUNNING" and time.monotonic() - t0 < 90:
        time.sleep(2)
        status, resp = api("GET", f"{base}/events/{eid}/solves/{run['runId']}", headers=auth)
        expect(status == 200, f"poll {status}")
        run = resp["solve"]
    expect(run["status"] == "DONE", f"solve ended {run['status']} {run.get('error')}")
    return run


def rows(tables):
    return [{k: t[k] for k in ("id", "label", "capacity", "warmth", "accessible")} for t in tables]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stack", required=True)
    ap.add_argument("--region", required=True)
    ap.add_argument("--csv", required=True)
    ap.add_argument("--hall", required=True)
    args = ap.parse_args()
    hall = json.loads(Path(args.hall).read_text(encoding="utf-8"))
    csv_text = Path(args.csv).read_text(encoding="utf-8")
    base = stack_url(args.stack, args.region)
    eid = None
    auth = {}
    try:
        status, body = api("POST", base + "/events", hall)
        expect(status == 201, f"create {status}")
        eid, auth = body["eventId"], {"x-edit-token": body["editToken"]}
        status, body = api("POST", f"{base}/events/{eid}/guests", {"csv": csv_text}, auth)
        expect(status == 201, f"import {status}")
        first = solve(base, eid, auth, {})
        print("CHECK solve PASS")

        assignment = first["result"]["assignment"]
        empty = [t for t, gs in assignment.items() if not gs]
        status, body = api("GET", f"{base}/events/{eid}", headers=auth)
        tables = rows(body["event"]["tables"])
        n_before = len(tables)

        # add a table, change a capacity
        tables.append({"label": "T15", "capacity": 8, "warmth": "neutral", "accessible": False})
        tables[0]["capacity"] = 12
        status, body = api("PUT", f"{base}/events/{eid}/tables", {"tables": tables}, auth)
        expect(status == 200, f"add/capacity {status} {body}")
        got = body["event"]["tables"]
        expect(len(got) == n_before + 1 and got[-1]["id"] == f"t{n_before + 1:02d}", "new id")
        expect(got[0]["capacity"] == 12, "capacity not changed")
        print("CHECK add_table PASS")

        # T12 -> neutral (heater), T5 -> draughty
        by_label = {t["label"]: t for t in got}
        for label, value in (("T12", "neutral"), ("T5", "draughty")):
            tid = by_label[label]["id"]
            status, body = api(
                "POST", f"{base}/events/{eid}/tables/{tid}/warmth", {"warmth": value}, auth
            )
            expect(status == 200, f"warmth {label} {status} {body}")
            now = {t["label"]: t["warmth"] for t in body["event"]["tables"]}
            expect(now[label] == value, f"{label} is {now[label]}")
        print("CHECK warmth PASS")

        # remove an empty table of the first plan (or the new one) and keep the rest
        victim = empty[0] if empty else got[-1]["id"]
        tables = [t for t in rows(body["event"]["tables"]) if t["id"] != victim]
        status, body = api("PUT", f"{base}/events/{eid}/tables", {"tables": tables}, auth)
        expect(status == 200, f"remove {status} {body}")
        expect(victim not in [t["id"] for t in body["event"]["tables"]], "table not removed")
        print("CHECK remove_table PASS")

        second = solve(base, eid, auth, {"keepSeatsFrom": first["runId"]})
        result = second["result"]
        expect(result["hardViolations"] == 0, f"hardViolations {result['hardViolations']}")
        print("CHECK reseat PASS")
    finally:
        if eid:
            status, _ = api("DELETE", f"{base}/events/{eid}", headers=auth)
            print(f"INFO delete status {status}")
    print("CHECK_HALL_EDIT PASS")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except AssertionError as exc:
        print(f"CHECK_HALL_EDIT FAIL: {exc}")
        sys.exit(1)
