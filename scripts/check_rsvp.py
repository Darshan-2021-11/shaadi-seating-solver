"""Live check for pins and late-RSVP re-solve (T18a, R2 F2 and F3). Uses urllib and boto3 only.

Usage: python scripts/check_rsvp.py --stack shaadi-seating-sandbox --region ap-south-1

Creates the demo event, imports the fixture, solves, pins one elder to T1, adds a family of 4
and removes 2 guests with POST .../guests/rsvp, re-solves with keepSeatsFrom, checks pinsKept
and 0 hard violations, then deletes the event. Last line: CHECK_RSVP PASS moved=<n> added=<m>.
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
ELDER = "Omprakash Bhardwaj"
REMOVE = ("Vikas Saxena", "Shweta Saxena")
FAMILY = [
    {"name": "Late Guest One", "household": "Late RSVP family", "group": "Groom family"},
    {"name": "Late Guest Two", "household": "Late RSVP family", "group": "Groom family"},
    {"name": "Late Guest Three", "household": "Late RSVP family", "group": "Groom family"},
    {"name": "Late Guest Four", "household": "Late RSVP family", "group": "Groom family",
     "elder": True},
]
SOLVE_TIMEOUT_S = 180
CONNECT_ATTEMPTS = 4


class CheckFail(Exception):
    pass


def request(method: str, url: str, body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    hdrs = {"content-type": "application/json"} if data is not None else {}
    hdrs.update(headers or {})
    req = urllib.request.Request(url, data=data, method=method, headers=hdrs)
    for attempt in range(CONNECT_ATTEMPTS):
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                status, raw = resp.status, resp.read()
            break
        except urllib.error.HTTPError as exc:
            status, raw = exc.code, exc.read()
            break
        except urllib.error.URLError as exc:
            # TLS handshake or connect failure: the request never reached the API, so a retry
            # cannot apply a write twice.
            if "handshake" not in str(exc) and "timed out" not in str(exc):
                raise
            if attempt == CONNECT_ATTEMPTS - 1:
                raise
            time.sleep(2 * (attempt + 1))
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


def stack_outputs(stack: str, region: str) -> dict:
    cfn = boto3.client("cloudformation", region_name=region)
    outs = cfn.describe_stacks(StackName=stack)["Stacks"][0].get("Outputs", [])
    return {o["OutputKey"]: o["OutputValue"] for o in outs}


def solve_and_wait(base: str, event_id: str, auth: dict, body: dict) -> tuple[str, dict]:
    status, resp = request("POST", f"{base}/events/{event_id}/solves", body=body, headers=auth)
    expect(status == 202, f"start solve status {status}, code {error_code(resp)}")
    run_id = resp["solve"]["runId"]
    deadline = time.time() + SOLVE_TIMEOUT_S
    while time.time() < deadline:
        time.sleep(3)
        status, resp = request("GET", f"{base}/events/{event_id}/solves/{run_id}", headers=auth)
        expect(status == 200, f"get solve status {status}")
        solve = resp["solve"]
        if solve["status"] == "DONE":
            return run_id, solve["result"]
        expect(solve["status"] == "RUNNING", f"solve {solve['status']}: {solve.get('error')}")
    raise CheckFail(f"solve {run_id} not DONE after {SOLVE_TIMEOUT_S} s")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stack", required=True)
    ap.add_argument("--region", required=True)
    args = ap.parse_args()

    check = "stack_outputs"
    base = event_id = auth = None
    moved = added = None
    failed = None
    try:
        base = stack_outputs(args.stack, args.region)["HttpApiUrl"].rstrip("/")
        print(f"CHECK {check} PASS")

        check = "create_event"
        status, body = request("POST", base + "/events", body=json.loads(HALL.read_text()))
        expect(status == 201, f"status {status}, code {error_code(body)}")
        event_id, auth = body["eventId"], {"x-edit-token": body["editToken"]}
        t1 = next(t["id"] for t in body["event"]["tables"] if t["label"] == "T1")
        print(f"CHECK {check} PASS")

        check = "import"
        status, body = request("POST", f"{base}/events/{event_id}/guests",
                               body={"csv": CSV.read_text(encoding="utf-8")}, headers=auth)
        expect(status == 201, f"status {status}, code {error_code(body)}")
        ids = {g["name"]: g["id"] for g in body["guests"]}
        expect(all(n in ids for n in (ELDER, *REMOVE)), "fixture guests missing")
        print(f"CHECK {check} PASS guests={body['guestCount']}")

        check = "first_solve"
        first_run, first = solve_and_wait(base, event_id, auth, {})
        expect(first["hardViolations"] == 0, f"hard {first['hardViolations']}")
        print(f"CHECK {check} PASS run={first_run} score={first['score']}")

        check = "pin_elder_t1"
        status, body = request("POST", f"{base}/events/{event_id}/constraints",
                               body={"kind": "PIN", "guestIds": [ids[ELDER]], "tableId": t1},
                               headers=auth)
        expect(status == 201, f"status {status}, code {error_code(body)}")
        pin = body["constraint"]
        expect(pin["kind"] == "PIN" and pin["tableId"] == t1, f"constraint {pin}")
        print(f"CHECK {check} PASS")

        check = "rsvp"
        remove_ids = [ids[n] for n in REMOVE]
        status, body = request("POST", f"{base}/events/{event_id}/guests/rsvp",
                               body={"add": FAMILY, "remove": remove_ids}, headers=auth)
        expect(status == 200, f"status {status}, code {error_code(body)}")
        new_ids = [g["id"] for g in body["added"]]
        expect(len(new_ids) == 4 and not set(new_ids) & set(ids.values()), f"added {new_ids}")
        expect(body["removed"] == remove_ids, f"removed {body['removed']}")
        expect(body["guestCount"] == len(ids) + 4 - 2, f"guestCount {body['guestCount']}")
        print(f"CHECK {check} PASS guests={body['guestCount']} added={len(new_ids)} removed=2")

        check = "resolve_keep_seats"
        _, second = solve_and_wait(base, event_id, auth, {"keepSeatsFrom": first_run})
        m = second["metrics"]
        moved, added = m["guestsMoved"], m["guestsAdded"]
        expect(second["hardViolations"] == 0, f"hard {second['hardViolations']}")
        expect(m["pinsKept"] == 1, f"pinsKept {m['pinsKept']}")
        expect(added == 4, f"guestsAdded {added}")
        seated = {g for gs in second["assignment"].values() for g in gs}
        expect(set(new_ids) <= seated, "added guests not seated")
        expect(not set(remove_ids) & seated, "removed guests still seated")
        expect(ids[ELDER] in second["assignment"][t1], "pinned elder not at T1")
        print(f"CHECK {check} PASS guestsMoved={moved} guestsAdded={added} "
              f"pinsKept={m['pinsKept']} hard=0 score={second['score']}")
    except Exception as exc:  # noqa: BLE001
        failed = f"{check}: {exc}"
    finally:
        if event_id is not None:
            status, _ = request("DELETE", f"{base}/events/{event_id}", headers=auth)
            if status == 200:
                print("CHECK delete_event PASS")
            elif failed is None:
                failed = f"delete_event: status {status}"
    if failed:
        print(f"CHECK_RSVP FAIL {failed}")
        return 1
    print(f"CHECK_RSVP PASS moved={moved} added={added}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
