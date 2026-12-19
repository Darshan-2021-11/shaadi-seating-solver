"""Live check of the read-only share link (R2 F4, T19a)."""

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
    failed = None
    try:
        base = stack_outputs(args.stack, args.region)["HttpApiUrl"].rstrip("/")
        print(f"CHECK {check} PASS")

        check = "create_event"
        status, body = request("POST", base + "/events", body=json.loads(HALL.read_text()))
        expect(status == 201, f"status {status}, code {error_code(body)}")
        event_id, auth = body["eventId"], {"x-edit-token": body["editToken"]}
        print(f"CHECK {check} PASS")

        check = "import"
        status, body = request("POST", f"{base}/events/{event_id}/guests",
                               body={"csv": CSV.read_text(encoding="utf-8")}, headers=auth)
        expect(status == 201, f"status {status}, code {error_code(body)}")
        guests = body["guests"]
        print(f"CHECK {check} PASS guests={body['guestCount']}")

        check = "latest_before_solve"
        status, body = request("GET", f"{base}/events/{event_id}/solves/latest", headers=auth)
        expect(status == 404, f"status {status}")
        print(f"CHECK {check} PASS")

        check = "solve"
        run_id, _ = solve_and_wait(base, event_id, auth, {})
        print(f"CHECK {check} PASS run={run_id}")

        check = "share"
        status, body = request("POST", f"{base}/events/{event_id}/share", headers=auth)
        expect(status == 201 and body.get("viewToken"), f"status {status}")
        view = {"x-view-token": body["viewToken"]}
        print(f"CHECK {check} PASS")

        check = "view_get_event"
        status, body = request("GET", f"{base}/events/{event_id}", headers=view)
        expect(status == 200, f"status {status}, code {error_code(body)}")
        expect("TokenHash" not in json.dumps(body), "token hash leaked")
        print(f"CHECK {check} PASS")

        check = "view_get_solve"
        status, body = request("GET", f"{base}/events/{event_id}/solves/{run_id}", headers=view)
        expect(status == 200, f"status {status}")
        print(f"CHECK {check} PASS")

        check = "view_post_rule_401"
        status, body = request(
            "POST", f"{base}/events/{event_id}/constraints",
            body={"kind": "APART", "guestIds": [guests[0]["id"], guests[1]["id"]]},
            headers=view)
        expect(status == 401 and error_code(body) == "UNAUTHORIZED",
               f"status {status}, code {error_code(body)}")
        print(f"CHECK {check} PASS")

        check = "view_get_latest"
        status, body = request("GET", f"{base}/events/{event_id}/solves/latest", headers=view)
        expect(status == 200 and body["solve"]["runId"] == run_id,
               f"status {status}, code {error_code(body)}")
        print(f"CHECK {check} PASS")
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
        print(f"CHECK_SHARE FAIL {failed}")
        return 1
    print("CHECK_SHARE PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
