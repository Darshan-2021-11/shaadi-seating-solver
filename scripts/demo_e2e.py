"""Replay demo shots S2-S6 against the live stack (T04c, AC-S5, AC-S6). urllib and boto3 only.

Usage: python scripts/demo_e2e.py --stack shaadi-seating-sandbox --region ap-south-1 \
    --csv demo/fixtures/sharma-verma-wedding.csv --hall demo/fixtures/hall-demo.json

Prints `CHECK <name> PASS` per check, an INFO line, then `E2E PASS`; on the first failure
prints `E2E FAIL: <check>: <detail>` and exits 1. Never prints guest names or tokens.
"""

import argparse
import json
import re
import socket
import ssl
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import boto3

UNCLES = ("Ramesh Mama", "Suresh Mama")
FRIENDS = ("Pinky Sharma", "Riya Verma")
EXPECTED_SUMMARY = {"guests": 120, "households": 40, "groups": 6, "elders": 14, "wheelchair": 2}


class CheckFail(Exception):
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


def mask_account(arn: str) -> str:
    """Hide the account id in an ARN before printing it."""
    return re.sub(r"^(arn:aws:states:[a-z0-9-]+:)\d{12}:", r"\1************:", arn or "")


def stack_outputs(stack: str, region: str) -> dict:
    cfn = boto3.client("cloudformation", region_name=region)
    outs = cfn.describe_stacks(StackName=stack)["Stacks"][0].get("Outputs", [])
    return {o["OutputKey"]: o["OutputValue"] for o in outs}


def history_events(sfn, arn: str) -> list[dict]:
    events: list[dict] = []
    kwargs = {"executionArn": arn, "maxResults": 1000}
    while True:
        resp = sfn.get_execution_history(**kwargs)
        events.extend(resp.get("events", []))
        token = resp.get("nextToken")
        if not token:
            return events
        kwargs["nextToken"] = token


def express_log_events(region: str, group: str, arn: str, wait: float = 60.0) -> list[dict]:
    """Events of one Express execution from its CloudWatch log group, polled for up to `wait` s."""
    logs = boto3.client("logs", region_name=region)
    deadline = time.monotonic() + wait
    events: list[dict] = []
    while True:
        events, kwargs = [], {"logGroupName": group, "filterPattern": f'"{arn}"'}
        while True:
            resp = logs.filter_log_events(**kwargs)
            for ev in resp.get("events", []):
                try:
                    events.append(json.loads(ev["message"]))
                except ValueError:
                    continue
            if not resp.get("nextToken"):
                break
            kwargs["nextToken"] = resp["nextToken"]
        done = any(e.get("type") == "ExecutionSucceeded" for e in events)
        if done or time.monotonic() > deadline:
            return events
        time.sleep(3)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stack", required=True)
    ap.add_argument("--region", required=True)
    ap.add_argument("--csv", required=True)
    ap.add_argument("--hall", required=True)
    args = ap.parse_args()

    hall = json.loads(Path(args.hall).read_text(encoding="utf-8"))
    csv_text = Path(args.csv).read_text(encoding="utf-8")
    check = "stack_outputs"
    try:
        outs = stack_outputs(args.stack, args.region)
        base = outs["HttpApiUrl"].rstrip("/")
        table = boto3.resource("dynamodb", region_name=args.region).Table(outs["DataTableName"])
        sfn = boto3.client("stepfunctions", region_name=args.region)

        # S2: create the event
        check = "s2_create"
        status, body = request("POST", base + "/events", body=hall)
        expect(status == 201, f"status {status}, code {error_code(body)}")
        event_id, token = body["eventId"], body["editToken"]
        auth = {"x-edit-token": token}
        meta = table.get_item(Key={"PK": "EVENT#" + event_id, "SK": "META"}).get("Item")
        expect(meta is not None, "META item missing in DynamoDB")
        tables = meta["tables"]
        warm = sum(1 for t in tables if t["warmth"] == "warm")
        draughty = sum(1 for t in tables if t["warmth"] == "draughty")
        accessible = sum(1 for t in tables if t["accessible"])
        expect(
            (len(tables), warm, draughty, accessible) == (14, 3, 3, 2),
            f"tables/warm/draughty/accessible = {len(tables)}/{warm}/{draughty}/{accessible}",
        )
        label_by_id = {t["id"]: t["label"] for t in tables}
        print(f"CHECK {check} PASS")

        # S3: import guests
        check = "s3_import"
        status, body = request(
            "POST", f"{base}/events/{event_id}/guests", body={"csv": csv_text}, headers=auth
        )
        expect(status == 201, f"status {status}, code {error_code(body)}")
        expect(body.get("summary") == EXPECTED_SUMMARY, f"summary {body.get('summary')}")
        guests = body["guests"]
        ids: dict[str, str] = {}
        for g in guests:
            if g["name"] in UNCLES + FRIENDS:
                expect(g["name"] not in ids, "duplicate rule guest name in fixture")
                ids[g["name"]] = g["id"]
        expect(len(ids) == 4, f"found {len(ids)} of the 4 rule guests")
        print(f"CHECK {check} PASS")

        # S4: rules
        check = "s4_rules"
        for kind, (a, b) in (("APART", UNCLES), ("TOGETHER", FRIENDS)):
            status, body = request(
                "POST",
                f"{base}/events/{event_id}/constraints",
                body={"kind": kind, "guestIds": [ids[a], ids[b]]},
                headers=auth,
            )
            expect(status == 201, f"{kind}: status {status}, code {error_code(body)}")
        print(f"CHECK {check} PASS")

        # S5: solve and poll
        check = "s5_solve"
        t0 = time.monotonic()
        status, body = request("POST", f"{base}/events/{event_id}/solves", body={}, headers=auth)
        expect(status == 202, f"status {status}, code {error_code(body)}")
        solve = body["solve"]
        run_id, arn = solve["runId"], solve["executionArn"]
        expect(bool(arn) and bool(solve.get("consoleUrl")), "executionArn or consoleUrl missing")
        expect(solve["status"] == "RUNNING", f"initial status {solve['status']}")
        while solve["status"] == "RUNNING" and time.monotonic() - t0 < 90:
            time.sleep(2)
            status, body = request(
                "GET", f"{base}/events/{event_id}/solves/{run_id}", headers=auth
            )
            expect(status == 200, f"poll status {status}, code {error_code(body)}")
            solve = body["solve"]
        solve_seconds = round(time.monotonic() - t0, 1)
        expect(
            solve["status"] == "DONE",
            f"status {solve['status']} after {solve_seconds}s, error {solve.get('error')}",
        )
        expect(solve_seconds <= 60, f"DONE after {solve_seconds}s (limit 60 s)")
        print(f"CHECK {check} PASS")

        check = "s5_sfn"
        if ":express:" in arn:
            # Express has no DescribeExecution or history API; read the execution log group.
            group = f"/aws/vendedlogs/states/{args.stack}-solve"
            events = express_log_events(args.region, group, arn)
            types = {e["type"] for e in events}
            expect("ExecutionSucceeded" in types, f"no ExecutionSucceeded, saw {sorted(types)}")
        else:
            desc = sfn.describe_execution(executionArn=arn)
            expect(desc["status"] == "SUCCEEDED", f"execution status {desc['status']}")
            events = history_events(sfn, arn)
        n_iter = sum(1 for e in events if e["type"] == "MapIterationSucceeded")
        expect(n_iter == 4, f"{n_iter} MapIterationSucceeded events")
        print(f"CHECK {check} PASS")

        # S6: result
        check = "s6_result"
        result = solve["result"]
        assignment = result["assignment"]
        seated = [g for gs in assignment.values() for g in gs]
        all_ids = {g["id"] for g in guests}
        expect(len(seated) == len(set(seated)), "a guest is seated more than once")
        expect(set(seated) == all_ids, f"{len(set(seated))} of {len(all_ids)} guests seated")
        expect(result["hardViolations"] == 0, f"hardViolations {result['hardViolations']}")
        table_of = {g: label_by_id[t] for t, gs in assignment.items() for g in gs}
        elders = [g["id"] for g in guests if "elder" in g["tags"]]
        wheel = [g["id"] for g in guests if "wheelchair" in g["tags"]]
        cold = [g for g in elders if table_of[g] in ("T12", "T13", "T14")]
        expect(not cold, f"{len(cold)} elders at T12-T14")
        expect(len(wheel) == 2, f"{len(wheel)} wheelchair users")
        bad = [g for g in wheel if table_of[g] not in ("T3", "T4")]
        expect(not bad, f"wheelchair users at {[table_of[g] for g in bad]}")
        expect(table_of[ids[UNCLES[0]]] != table_of[ids[UNCLES[1]]], "uncles at the same table")
        expect(
            table_of[ids[FRIENDS[0]]] == table_of[ids[FRIENDS[1]]], "friends at different tables"
        )
        elders_at_warm = result["metrics"]["eldersAtWarm"]
        expect(elders_at_warm >= 10, f"eldersAtWarm {elders_at_warm}")
        expect(len(result["candidates"]) == 4, f"{len(result['candidates'])} candidates")
        print(f"CHECK {check} PASS")

        check = "s6_dynamodb"
        item = table.get_item(Key={"PK": "EVENT#" + event_id, "SK": "SOLVE#" + run_id}).get("Item")
        expect(item is not None, "SOLVE item missing")
        expect(item["status"] == "DONE", f"status {item['status']}")
        expect((item.get("result") or {}).get("bestSeed") is not None, "result.bestSeed missing")
        print(f"CHECK {check} PASS")
    except Exception as exc:  # noqa: BLE001
        print(f"E2E FAIL: {check}: {exc}")
        return 1

    print(
        f"INFO eventId={event_id} runId={run_id} executionArn={mask_account(arn)} "
        f"solve_seconds={solve_seconds} eldersAtWarm={elders_at_warm}/14 "
        f"bestSeed={result['bestSeed']}"
    )
    print("E2E PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
