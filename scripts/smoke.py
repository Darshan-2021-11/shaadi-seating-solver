"""Smoke test for the deployed stack (T03). Uses urllib and boto3 only.

Usage: python scripts/smoke.py --stack shaadi-seating-sandbox --region ap-south-1
"""

import argparse
import json
import socket
import ssl
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import boto3

HALL = Path(__file__).resolve().parent.parent / "demo" / "fixtures" / "hall-demo.json"


class SmokeFail(Exception):
    pass


CONNECT_ATTEMPTS = 4


def _is_connect_error(exc: BaseException) -> bool:
    """True for errors that happen before any HTTP response: TLS handshake or connect
    timeouts, resets. Never true for an HTTP status."""
    if isinstance(exc, urllib.error.HTTPError):
        return False
    if isinstance(exc, urllib.error.URLError):
        return _is_connect_error(exc.reason) if isinstance(exc.reason, BaseException) else True
    return isinstance(exc, (ssl.SSLError, socket.timeout, TimeoutError, ConnectionResetError))


def urlopen_retry(req):
    """urlopen with up to 4 tries (backoff 1, 2, 4 s) on connection or handshake errors only.
    The request never reached the API, so a retry cannot apply a write twice. Returns
    (status, body bytes, headers); HTTP error statuses are returned, not retried."""
    for attempt in range(CONNECT_ATTEMPTS):
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                return resp.status, resp.read(), resp.headers
        except urllib.error.HTTPError as exc:
            return exc.code, exc.read(), exc.headers
        except (urllib.error.URLError, ssl.SSLError, OSError) as exc:
            if not _is_connect_error(exc) or attempt == CONNECT_ATTEMPTS - 1:
                raise
            time.sleep(2**attempt)
    raise AssertionError("unreachable")


def request(method: str, url: str, body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    hdrs = {"content-type": "application/json"} if data is not None else {}
    hdrs.update(headers or {})
    req = urllib.request.Request(url, data=data, method=method, headers=hdrs)
    status, raw, rh = urlopen_retry(req)
    try:
        parsed = json.loads(raw) if raw else None
    except ValueError:
        parsed = None
    return status, parsed, {k.lower(): v for k, v in rh.items()}


def expect(cond: bool, detail: str) -> None:
    if not cond:
        raise SmokeFail(detail)


def stack_outputs(stack: str, region: str) -> dict:
    cfn = boto3.client("cloudformation", region_name=region)
    outs = cfn.describe_stacks(StackName=stack)["Stacks"][0].get("Outputs", [])
    return {o["OutputKey"]: o["OutputValue"] for o in outs}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stack", required=True)
    ap.add_argument("--region", required=True)
    args = ap.parse_args()

    check = "stack_outputs"
    try:
        outs = stack_outputs(args.stack, args.region)
        base = outs["HttpApiUrl"].rstrip("/")
        table = outs["DataTableName"]

        check = "create_event"
        hall = json.loads(HALL.read_text())
        status, body, _ = request("POST", base + "/events", body=hall)
        expect(status == 201, f"status {status}, body {body}")
        expect(isinstance(body, dict) and body.get("eventId") and body.get("editToken"),
               "missing eventId or editToken")
        event_id, token = body["eventId"], body["editToken"]
        print(f"CHECK {check} PASS")

        check = "get_event"
        status, body, _ = request("GET", f"{base}/events/{event_id}",
                                  headers={"x-edit-token": token})
        expect(status == 200, f"status {status}, body {body}")
        n = len(body["event"]["tables"])
        expect(n == 14, f"expected 14 tables, got {n}")
        print(f"CHECK {check} PASS")

        check = "unauthorized"
        status, body, _ = request("GET", f"{base}/events/{event_id}")
        expect(status == 401, f"status {status}")
        expect((body or {}).get("error", {}).get("code") == "UNAUTHORIZED", f"body {body}")
        print(f"CHECK {check} PASS")

        check = "not_found"
        status, body, _ = request("GET", f"{base}/events/doesnotexist",
                                  headers={"x-edit-token": token})
        expect(status == 404, f"status {status}")
        expect((body or {}).get("error", {}).get("code") == "NOT_FOUND", f"body {body}")
        print(f"CHECK {check} PASS")

        check = "cors"
        status, _, hdrs = request("OPTIONS", base + "/events", headers={
            "Origin": "https://example.com",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,x-edit-token",
        })
        expect(status in (200, 204), f"status {status}")
        expect("access-control-allow-origin" in hdrs, "no access-control-allow-origin header")
        print(f"CHECK {check} PASS")

        check = "dynamodb_meta"
        ddb = boto3.client("dynamodb", region_name=args.region)
        item = ddb.get_item(TableName=table,
                            Key={"PK": {"S": "EVENT#" + event_id}, "SK": {"S": "META"}})
        item = item.get("Item")
        expect(item is not None, "META item not found")
        expect(item.get("guestCount", {}).get("N") == "0", "guestCount is not 0")
        print(f"CHECK {check} PASS")
    except Exception as exc:  # noqa: BLE001
        print(f"SMOKE FAIL: {check}: {exc}")
        return 1
    print("SMOKE PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
