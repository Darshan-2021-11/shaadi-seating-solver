"""Create more showcase events (a full wedding week) on the live stack.

Each event has its own hall with mixed table sizes, a generated guest list with fictional names,
rules, and a solved plan. Prints read-only links. With --tokens FILE it also writes the edit
tokens to FILE (keep it out of git) so a browser can be given edit access for screen capture.

Usage: python scripts/make_showcase_more.py --stack shaadi-seating-sandbox --region ap-south-1
"""

import argparse
import json
import random
import sys

from check_chaos_cap import create_event, preview, request, solve_and_wait, stack_outputs
from make_showcase import accept, end_date, share

FIRST = ("Aarav Vihaan Ishaan Kabir Rohan Arjun Dev Kunal Nikhil Pranav Yash Rahul Siddharth "
         "Ananya Diya Isha Kavya Meera Naina Priya Riya Saanvi Tara Zoya Pooja Neha Aditi").split()
LAST = ("Agarwal Bansal Chopra Desai Gill Iyer Joshi Kapoor Khanna Malhotra Menon Nair Patel "
        "Rao Reddy Saxena Sethi Shetty Sinha Tandon Verma Walia").split()
ELDERS = ("Dadaji Daadi Nanaji Naani Bade Papa Badi Mummy").split(" ")
GROUPS = ("Bride family", "Groom family", "Bride friends", "Groom friends", "Office", "Neighbours")


def hall(name: str, caps: list[int], warm: int, draughty: int, accessible: int) -> dict:
    tables = []
    for i, cap in enumerate(caps):
        warmth = "warm" if i < warm else "draughty" if i >= len(caps) - draughty else "neutral"
        tables.append({"label": f"T{i + 1}", "capacity": cap, "warmth": warmth,
                       "accessible": warm <= i < warm + accessible})
    return {"name": name, "endDate": end_date(), "tables": tables}


def guests_csv(n: int, seed: int) -> str:
    r = random.Random(seed)
    rows, i, used = ["name,household,group,tags"], 0, set()
    while i < n:
        last = r.choice(LAST)
        house = f"{last} family {len(rows)}"
        group = r.choice(GROUPS)
        for _ in range(min(r.choice([1, 2, 2, 3, 4, 4, 5]), n - i)):
            elder = r.random() < 0.1
            tags = ["elder"] if elder else []
            if r.random() < 0.02:
                tags.append("wheelchair")
            first = f"{r.choice(ELDERS)} {r.choice(FIRST)}" if elder else r.choice(FIRST)
            name = f"{first} {last}"
            while name in used:
                name = f"{first} {last} {r.randrange(2, 99)}"
            used.add(name)
            rows.append(f"{name},{house},{group},{';'.join(tags)}")
            i += 1
    return "\n".join(rows)


def add_rules(base, eid, auth, guests, n_apart, n_together, seed):
    r = random.Random(seed)
    by_house = {}
    for g in guests:
        by_house.setdefault(g["household"], []).append(g["id"])
    houses = list(by_house)
    made = {"APART": 0, "TOGETHER": 0}
    tries = 0
    while (made["APART"] < n_apart or made["TOGETHER"] < n_together) and tries < 200:
        tries += 1
        kind = "APART" if made["APART"] < n_apart else "TOGETHER"
        h1, h2 = r.sample(houses, 2)
        pair = [r.choice(by_house[h1]), r.choice(by_house[h2])]
        status, _, _ = request("POST", f"{base}/events/{eid}/constraints",
                               {"kind": kind, "guestIds": pair}, auth)
        if status == 201:
            made[kind] += 1
    return made


def build(base, spec, tokens):
    eid, auth, _ = create_event(base, hall(spec["name"], spec["caps"], *spec["zones"]))
    status, body, _ = request("POST", f"{base}/events/{eid}/guests",
                              {"csv": guests_csv(spec["guests"], spec["seed"])}, auth)
    assert status == 201, (status, body)
    made = add_rules(base, eid, auth, body["guests"], spec["apart"], spec["together"], spec["seed"])
    _, res, _ = solve_and_wait(base, eid, auth, {})
    note = f"{spec['guests']} guests, {len(spec['caps'])} tables ({min(spec['caps'])}-{max(spec['caps'])} seats), " \
           f"{made['APART']} apart + {made['TOGETHER']} together rules, hard rules broken {res['hardViolations']}"
    if spec.get("late") is not None:
        late = [{"name": f"{n} Bhalla", "household": "Bhalla family (late)", "group": "Groom family"}
                for n in ("Vikram", "Simran", "Kabir", "Mira")]
        status, _, _ = request("POST", f"{base}/events/{eid}/guests/rsvp", {"add": late}, auth)
        assert status == 200, status
        p, _ = preview(base, eid, auth, spec["late"])
        if p["solve"]:
            accept(base, eid, auth, p)
        note += f"; late RSVP of 4 with Chaos Cap {spec['late']}: {p['message']}"
    tokens[eid] = {"name": spec["name"], "editToken": auth["x-edit-token"]}
    return note, share(base, eid, auth)


SPECS = [
    {"name": "Showcase 5: Haldi morning", "guests": 48, "seed": 11, "apart": 2, "together": 2,
     "caps": [6, 8, 8, 6, 10, 8, 6], "zones": (2, 1, 1), "late": 0},
    {"name": "Showcase 6: Mehendi lunch", "guests": 90, "seed": 12, "apart": 4, "together": 3,
     "caps": [8, 10, 12, 8, 6, 10, 12, 8, 10, 6, 8], "zones": (3, 2, 2), "late": 20},
    {"name": "Showcase 7: Sangeet night", "guests": 220, "seed": 13, "apart": 10, "together": 6,
     "caps": [10, 12, 8, 14, 10, 12, 8, 10, 12, 14, 10, 8, 12, 10, 14, 8, 10, 12, 10, 8, 12, 10, 14],
     "zones": (5, 4, 3), "late": None},
    {"name": "Showcase 8: Reception, 390 guests", "guests": 390, "seed": 14, "apart": 20, "together": 10,
     "caps": [10, 12, 10, 8, 10, 12, 10, 8, 10, 10] * 4, "zones": (8, 8, 6), "late": None},
]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--stack", required=True)
    ap.add_argument("--region", required=True)
    ap.add_argument("--tokens")
    args = ap.parse_args()
    base = stack_outputs(args.stack, args.region)["HttpApiUrl"].rstrip("/")
    tokens = {}
    for spec in SPECS:
        try:
            note, url = build(base, spec, tokens)
            print(f"SHOWCASE {spec['name']}: {note}\n  {url}", flush=True)
        except Exception as exc:  # noqa: BLE001
            print(f"SHOWCASE_FAIL {spec['name']}: {exc}", flush=True)
        if args.tokens:
            with open(args.tokens, "w") as fh:
                json.dump(tokens, fh)
    return 0


if __name__ == "__main__":
    sys.exit(main())
