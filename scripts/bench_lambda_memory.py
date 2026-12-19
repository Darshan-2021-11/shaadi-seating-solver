"""Solver Lambda memory bench (T25). Runs N solves with demo_e2e's solve path against the
deployed stack, then reads each solve-worker REPORT line (billed ms, max memory).

Deploy first: make deploy SOLVER_MEMORY=<n>. Then:
  python scripts/bench_lambda_memory.py --stack S --region ap-south-1 --memory 1024
Prints one JSON line: memory, median user wait, median billed ms, max memory used.
"""

import argparse
import json
import re
import statistics
import time
from pathlib import Path

import boto3

from demo_e2e import request, stack_outputs

ROOT = Path(__file__).resolve().parent.parent
REPORT = re.compile(r"Billed Duration: (\d+) ms.*?Max Memory Used: (\d+) MB")


def one_solve(base: str, hall: dict, csv_text: str) -> tuple[float, str]:
    _, body = request("POST", base + "/events", body=hall)
    eid, auth = body["eventId"], {"x-edit-token": body["editToken"]}
    request("POST", f"{base}/events/{eid}/guests", body={"csv": csv_text}, headers=auth)
    t0 = time.monotonic()
    _, body = request("POST", f"{base}/events/{eid}/solves", body={}, headers=auth)
    run_id, solve = body["solve"]["runId"], body["solve"]
    while solve["status"] == "RUNNING" and time.monotonic() - t0 < 90:
        time.sleep(1)
        _, body = request("GET", f"{base}/events/{eid}/solves/{run_id}", headers=auth)
        solve = body["solve"]
    wait = time.monotonic() - t0
    assert solve["status"] == "DONE", solve.get("error")
    request("DELETE", f"{base}/events/{eid}", headers=auth)
    return wait, solve["executionArn"]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stack", required=True)
    ap.add_argument("--region", required=True)
    ap.add_argument("--memory", required=True, type=int)
    ap.add_argument("--runs", type=int, default=3)
    args = ap.parse_args()
    hall = json.loads((ROOT / "demo/fixtures/hall-demo.json").read_text())
    csv_text = (ROOT / "demo/fixtures/sharma-verma-wedding.csv").read_text(encoding="utf-8")
    base = stack_outputs(args.stack, args.region)["HttpApiUrl"].rstrip("/")
    start_ms = int(time.time() * 1000)
    runs = [one_solve(base, hall, csv_text) for _ in range(args.runs)]
    waits = [w for w, _ in runs]  # client-side; includes any TLS retry stalls
    time.sleep(15)  # let CloudWatch ingest the REPORT lines
    logs = boto3.client("logs", region_name=args.region)
    group = f"/aws/lambda/{args.stack}-solve-worker"
    billed, used, kwargs = (
        [],
        [],
        {"logGroupName": group, "startTime": start_ms, "filterPattern": "REPORT"},
    )
    while True:
        resp = logs.filter_log_events(**kwargs)
        for ev in resp["events"]:
            m = REPORT.search(ev["message"])
            if m:
                billed.append(int(m.group(1)))
                used.append(int(m.group(2)))
        if not resp.get("nextToken"):
            break
        kwargs["nextToken"] = resp["nextToken"]
    print(
        json.dumps(
            {
                "memory": args.memory,
                "waits_s": [round(w, 1) for w in waits],
                "median_wait_s": round(statistics.median(waits), 2),
                "workers": len(billed),
                "median_billed_ms": statistics.median(billed),
                "max_memory_mb": max(used),
            }
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
