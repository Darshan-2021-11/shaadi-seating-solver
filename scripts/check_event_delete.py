"""Live check for DELETE /events/{eventId} (T14a). Uses urllib and boto3 only.

Usage: python scripts/check_event_delete.py --stack shaadi-seating-sandbox --region ap-south-1
"""

import argparse
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

import boto3

FIXTURES = Path(__file__).resolve().parent.parent / "demo" / "fixtures"
HALL = FIXTURES / "hall-demo.json"
CSV = FIXTURES / "sharma-verma-wedding.csv"
PAIR = ("Ramesh Mama", "Suresh Mama")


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


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stack", required=True)
    ap.add_argument("--region", required=True)
    args = ap.parse_args()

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
        event_url = f"{base}/events/{event_id}"
        print(f"CHECK {check} PASS")

        check = "import_201"
        status, body = request("POST", event_url + "/guests",
                               body={"csv": CSV.read_text(encoding="utf-8")}, headers=auth)
        expect(status == 201, f"status {status}, code {error_code(body)}")
        ids = {g.get("name"): g["id"] for g in body.get("guests") or []}
        pair = [ids.get(n) for n in PAIR]
        expect(all(pair), f"guests not found: {PAIR}")
        print(f"CHECK {check} PASS")

        check = "add_rule_201"
        status, body = request("POST", event_url + "/constraints",
                               body={"kind": "APART", "guestIds": pair}, headers=auth)
        expect(status == 201, f"status {status}, code {error_code(body)}")
        print(f"CHECK {check} PASS")

        check = "delete_no_token_401"
        status, body = request("DELETE", event_url)
        expect(status == 401, f"status {status}")
        expect(error_code(body) == "UNAUTHORIZED", f"code {error_code(body)}")
        status, body = request("GET", event_url, headers=auth)
        expect(status == 200, f"event gone after 401: status {status}")
        print(f"CHECK {check} PASS")

        check = "delete_200"
        status, body = request("DELETE", event_url, headers=auth)
        expect(status == 200, f"status {status}, code {error_code(body)}")
        expect(body == {"deleted": event_id}, f"body {body}")
        print(f"CHECK {check} PASS")

        check = "get_after_delete_404"
        status, body = request("GET", event_url, headers=auth)
        expect(status == 404, f"status {status}")
        expect(error_code(body) == "NOT_FOUND", f"code {error_code(body)}")
        print(f"CHECK {check} PASS")

        check = "delete_again_404"
        status, body = request("DELETE", event_url, headers=auth)
        expect(status == 404, f"status {status}")
        expect(error_code(body) == "NOT_FOUND", f"code {error_code(body)}")
        print(f"CHECK {check} PASS")
    except Exception as exc:  # noqa: BLE001
        print(f"CHECK_EVENT_DELETE FAIL: {check}: {exc}")
        return 1
    print("CHECK_EVENT_DELETE PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
