"""Live check for guest CSV import (T04a, AC-S3). Uses urllib and boto3 only.

Usage: python scripts/check_import.py --stack shaadi-seating-sandbox --region ap-south-1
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
        table = outs["DataTableName"]
        print(f"CHECK {check} PASS")

        check = "create_event"
        status, body = request("POST", base + "/events", body=json.loads(HALL.read_text()))
        expect(status == 201, f"status {status}, code {error_code(body)}")
        event_id, token = body["eventId"], body["editToken"]
        auth = {"x-edit-token": token}
        print(f"CHECK {check} PASS")

        check = "import_201"
        csv_text = CSV.read_text(encoding="utf-8")
        status, body = request("POST", f"{base}/events/{event_id}/guests",
                               body={"csv": csv_text}, headers=auth)
        expect(status == 201, f"status {status}, code {error_code(body)}")
        summary = body.get("summary") or {}
        expect(summary.get("guests") == 120, f"summary guests {summary.get('guests')}")
        expect(summary.get("households") == 40, f"summary households {summary.get('households')}")
        expect(body.get("guestCount") == 120, f"guestCount {body.get('guestCount')}")
        households = summary["households"]
        print(f"CHECK {check} PASS")

        check = "reimport_409"
        status, body = request("POST", f"{base}/events/{event_id}/guests",
                               body={"csv": csv_text}, headers=auth)
        expect(status == 409, f"status {status}")
        expect(error_code(body) == "GUESTS_ALREADY_IMPORTED", f"code {error_code(body)}")
        print(f"CHECK {check} PASS")

        ddb = boto3.client("dynamodb", region_name=args.region)
        pk = {"S": "EVENT#" + event_id}

        check = "dynamodb_guests"
        item = ddb.get_item(TableName=table, Key={"PK": pk, "SK": {"S": "GUESTS"}}).get("Item")
        expect(item is not None, "GUESTS item not found")
        n = len(item.get("guests", {}).get("L", []))
        expect(n == 120, f"GUESTS item holds {n} guests")
        print(f"CHECK {check} PASS")

        check = "dynamodb_meta"
        item = ddb.get_item(TableName=table, Key={"PK": pk, "SK": {"S": "META"}}).get("Item")
        expect(item is not None, "META item not found")
        gc = item.get("guestCount", {}).get("N")
        expect(gc == "120", f"guestCount is {gc}")
        print(f"CHECK {check} PASS")
    except Exception as exc:  # noqa: BLE001
        print(f"CHECK_IMPORT FAIL: {check}: {exc}")
        return 1
    print(f"CHECK_IMPORT PASS guests=120 households={households}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
