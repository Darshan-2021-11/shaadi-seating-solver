"""Create showcase events on the live stack and print read-only links for the README.

Each event reproduces one verified scenario so a judge can open its result in the real UI:
  1. Demo wedding, solved (annealing, 4 seeds).
  2. Demo wedding after a late RSVP of 4, re-seated with a Chaos Cap of 10 and accepted (CP-SAT).
  3. Tight hall (7 and 5 seats): a late household of 4; cap 0 is proven impossible, cap 10 accepted.
  4. Impossible hall (4 and 2 seats, two families of 3): the CP-SAT fallback proves no seating fits.
Events end END_DAYS from today, so their data is deleted 7 days after that.

Usage: python scripts/make_showcase.py --stack shaadi-seating-sandbox --region ap-south-1
"""

import argparse
import datetime as dt
import json
import sys
import time
from pathlib import Path

from check_chaos_cap import (
    FAMILY,
    SOLVE_TIMEOUT_S,
    create_event,
    preview,
    request,
    solve_and_wait,
    stack_outputs,
)

ROOT = Path(__file__).resolve().parent.parent
APP = "https://main.d173emqz87pvbh.amplifyapp.com"
END_DAYS = 60
MIXED_CAPS = (12, 12, 10, 10, 8, 8, 12, 10, 8, 6, 12, 10, 8, 14)


def end_date() -> str:
    return (dt.date.today() + dt.timedelta(days=END_DAYS)).isoformat()


def share(base: str, eid: str, auth: dict) -> str:
    status, body, _ = request("POST", f"{base}/events/{eid}/share", None, auth)
    assert status == 201, (status, body)
    return f"{APP}/#/v/{eid}?t={body['viewToken']}"


def accept(base: str, eid: str, auth: dict, p: dict) -> None:
    rid = p["solve"]["runId"]
    status, body, _ = request("POST", f"{base}/events/{eid}/reseat-preview/{rid}/accept", {}, auth)
    assert status == 200, (status, body)


def demo_event(base: str, name: str) -> tuple[str, dict]:
    hall = json.loads((ROOT / "demo/fixtures/hall-demo.json").read_text())
    hall["name"], hall["endDate"] = name, end_date()
    # Mixed table sizes (6 to 14 seats, still 140 in total) to show the solver is not tied to equal tables.
    for t, cap in zip(hall["tables"], MIXED_CAPS):
        t["capacity"] = cap
    eid, auth, _ = create_event(base, hall)
    csv = (ROOT / "demo/fixtures/sharma-verma-wedding.csv").read_text(encoding="utf-8")
    status, _, _ = request("POST", f"{base}/events/{eid}/guests", {"csv": csv}, auth)
    assert status == 201, status
    solve_and_wait(base, eid, auth, {})
    return eid, auth


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stack", required=True)
    ap.add_argument("--region", required=True)
    args = ap.parse_args()
    base = stack_outputs(args.stack, args.region)["HttpApiUrl"].rstrip("/")
    links = []

    eid, auth = demo_event(base, "Showcase 1: Sharma-Verma wedding")
    links.append(("Demo wedding, 120 guests, solved by 4 annealing runs", share(base, eid, auth)))

    eid, auth = demo_event(base, "Showcase 2: late RSVP, Chaos Cap 10")
    status, _, _ = request("POST", f"{base}/events/{eid}/guests/rsvp", {"add": FAMILY}, auth)
    assert status == 200, status
    p, _ = preview(base, eid, auth, 10)
    accept(base, eid, auth, p)
    links.append((f"Same wedding after 4 late guests, Chaos Cap 10: {p['message']}", share(base, eid, auth)))

    tight = {
        "name": "Showcase 3: tight hall, cap 0 impossible",
        "endDate": end_date(),
        "tables": [
            {"label": "T1", "capacity": 7, "warmth": "neutral", "accessible": True},
            {"label": "T2", "capacity": 5, "warmth": "neutral", "accessible": True},
        ],
    }
    eid, auth, ev = create_event(base, tight)
    t1, t2 = (t["id"] for t in ev["tables"])
    rows = ["name,household,group,tags"]
    rows += [f"Asha {s},Asha family,," for s in ("Rao", "Iyer", "Nair")]
    rows += [f"Bunty {s},Bunty family,," for s in ("Gill", "Sodhi", "Bedi")]
    rows += [f"Chetan {s},Chetan family,," for s in ("Shah", "Modi")]
    status, body, _ = request("POST", f"{base}/events/{eid}/guests", {"csv": "\n".join(rows)}, auth)
    assert status == 201, status
    seat = {g["id"]: (t2 if g["name"].startswith("Bunty") else t1) for g in body["guests"]}
    status, _, _ = request("POST", f"{base}/events/{eid}/solves", {"manualAssignment": seat}, auth)
    assert status == 201, status
    late = [{"name": f"Dimple {s}", "household": "Dimple family"} for s in ("Kaur", "Rana", "Sethi", "Bhatt")]
    status, _, _ = request("POST", f"{base}/events/{eid}/guests/rsvp", {"add": late}, auth)
    assert status == 200, status
    p0, _ = preview(base, eid, auth, 0)
    p10, _ = preview(base, eid, auth, 10)
    accept(base, eid, auth, p10)
    links.append((f"Tight hall: cap 0 says \"{p0['message']}\"; cap 10 accepted: {p10['message']}", share(base, eid, auth)))

    hall = {
        "name": "Showcase 4: impossible hall",
        "endDate": end_date(),
        "tables": [
            {"label": "T1", "capacity": 4, "warmth": "neutral", "accessible": True},
            {"label": "T2", "capacity": 2, "warmth": "neutral", "accessible": True},
        ],
    }
    eid, auth, _ = create_event(base, hall)
    csv = "name,household,group,tags\n" + "\n".join(
        f"{n},{n.split()[1]} family,," for n in
        ("Ravi Kumar", "Sita Kumar", "Om Kumar", "Arjun Mehra", "Neha Mehra", "Ira Mehra")
    )
    status, _, _ = request("POST", f"{base}/events/{eid}/guests", {"csv": csv}, auth)
    assert status == 201, status
    status, body, _ = request("POST", f"{base}/events/{eid}/solves", {}, auth)
    assert status == 202, (status, body)
    rid, deadline = body["solve"]["runId"], time.time() + SOLVE_TIMEOUT_S
    while time.time() < deadline:
        time.sleep(1.5)
        _, body, _ = request("GET", f"{base}/events/{eid}/solves/{rid}", None, auth)
        if body["solve"]["status"] != "RUNNING":
            break
    res = body["solve"]["result"]
    links.append((f"Impossible hall (two families of 3, tables of 4 and 2 seats): hardRulesImpossible={res.get('hardRulesImpossible')}", share(base, eid, auth)))

    for label, url in links:
        print(f"SHOWCASE {label}\n  {url}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
