"""Evaluate candidate Bedrock models for POST .../constraints/parse (task T17a).

Usage (from the repo root; real Bedrock calls, one pass, 10 sentences per model):
    AWS_PROFILE=shaadi AWS_REGION=ap-south-1 uv run --project backend --python 3.12 \
        python scripts/eval_parse_models.py [model_id ...]

Uses the fictional fixture guests only. Prints a markdown table and per-sentence results.
Never prints credentials or the account id.
"""

import statistics
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend" / "src"))

import boto3  # noqa: E402
from botocore.config import Config  # noqa: E402

from api import bedrock_parse as bp  # noqa: E402
from api.http import ApiError  # noqa: E402
from seating.csv_import import parse_guests_csv  # noqa: E402
from seating.models import Guest, Table  # noqa: E402

CANDIDATES = [
    "apac.amazon.nova-micro-v1:0",
    "apac.amazon.nova-lite-v1:0",
    "meta.llama3-8b-instruct-v1:0",
    "mistral.ministral-3-3b-instruct",
    "mistral.ministral-3-8b-instruct",
    "in.anthropic.claude-haiku-4-5-20251001-v1:0",
]

# USD per 1M tokens (input, output). UNVERIFIED: from memory of public list prices, not read
# from the AWS pricing page in this run. Models absent here are reported as "unverified".
PRICES = {
    "apac.amazon.nova-micro-v1:0": (0.035, 0.14),
    "apac.amazon.nova-lite-v1:0": (0.06, 0.24),
    "in.anthropic.claude-haiku-4-5-20251001-v1:0": (1.00, 5.00),
}

# (text, expected proposals as {(kind, frozenset(names))}, expects non-empty unmatched)
CASES = [
    (
        "Keep Ramesh Mama and Suresh Mama at different tables.",
        {("APART", frozenset({"Ramesh Mama", "Suresh Mama"}))},
        False,
    ),
    (
        "Put Rajesh Sharma and Dinesh Mehra together.",
        {("TOGETHER", frozenset({"Rajesh Sharma", "Dinesh Mehra"}))},
        False,
    ),
    (
        "Dadi should sit with Ramesh mama.",
        {("TOGETHER", frozenset({"Kamla Devi (Dadi)", "Ramesh Mama"}))},
        False,
    ),
    (
        "Pinky Sharma and Tarun Chopra must not sit together.",
        {("APART", frozenset({"Pinky Sharma", "Tarun Chopra"}))},
        False,
    ),
    (
        "Keep Alok Mishra away from Harish Pandey, and seat Naveen Joshi with Prakash Dubey.",
        {
            ("APART", frozenset({"Alok Mishra", "Harish Pandey"})),
            ("TOGETHER", frozenset({"Naveen Joshi", "Prakash Dubey"})),
        },
        False,
    ),
    (
        "Vikas Saxena aur Sunil Gupta ko ek hi table pe baithao.",
        {("TOGETHER", frozenset({"Vikas Saxena", "Sunil Gupta"}))},
        False,
    ),
    (
        "Ashok Bansal ko Pankaj Agarwal ke saath mat bithana.",
        {("APART", frozenset({"Ashok Bansal", "Pankaj Agarwal"}))},
        False,
    ),
    ("Keep Bunty Chacha away from Ramesh Mama.", set(), True),
    ("Please make sure the dal is not too spicy and play old Bollywood songs.", set(), False),
    ("Put Dadi at table T1.", set(), False),
]


def load():
    guests = parse_guests_csv((ROOT / "demo/fixtures/sharma-verma-wedding.csv").read_text())
    # parse_guests_csv returns guests with ids g001.. in row order
    tables = [Table(f"t{i:02d}", f"T{i}", 10, "neutral", False) for i in range(1, 13)]
    return guests, tables


def score(guests: list[Guest], raw: str, expected, want_unmatched) -> tuple[bool, str]:
    try:
        proposals, unmatched = bp.validate_output(raw, guests)
    except ApiError:
        return False, "invalid JSON/shape"
    names = {g.id: g.name for g in guests}
    got = {(p["kind"], frozenset(names[i] for i in p["guestIds"])) for p in proposals}
    if got != expected:
        return False, "wrong rules"
    if want_unmatched and not unmatched:
        return False, "name not in unmatched"
    return True, "ok"


def main(models):
    guests, tables = load()
    session = boto3.Session(region_name="ap-south-1")
    client = session.client(
        "bedrock-runtime",
        config=Config(read_timeout=bp.TIMEOUT_S, connect_timeout=5, retries={"max_attempts": 1}),
    )
    rows = []
    for mid in models:
        passes, lats, tin, tout, notes = 0, [], [], [], []
        for i, (text, expected, want_un) in enumerate(CASES, 1):
            try:
                raw, usage, lat = bp.call_model(
                    client, mid, bp.SYSTEM_PROMPT, bp.build_user_prompt(guests, tables, text)
                )
            except ApiError as exc:
                notes.append(f"{i}:{exc.code}")
                continue
            except Exception as exc:  # noqa: BLE001
                notes.append(f"{i}:{type(exc).__name__}")
                continue
            ok, why = score(guests, raw, expected, want_un)
            passes += ok
            lats.append(lat)
            tin.append(usage.get("inputTokens", 0))
            tout.append(usage.get("outputTokens", 0))
            if not ok:
                notes.append(f"{i}:{why}")
        price = PRICES.get(mid)
        n = max(len(tin), 1)
        ai, ao = sum(tin) / n, sum(tout) / n
        cost = (
            f"${(ai * price[0] + ao * price[1]) / 1e6 * 1000:.3f}"
            if price and tin
            else "unverified"
        )
        rows.append(
            (
                mid,
                passes,
                int(statistics.median(lats)) if lats else None,
                int(ai),
                int(ao),
                cost,
                notes,
            )
        )
        print(f"done {mid}: {passes}/10", flush=True)
    print(
        "\n| model | passes/10 | median latency ms | avg in/out tokens "
        "| cost per 1000 parses | failures |"
    )
    print("|---|---|---|---|---|---|")
    for mid, p, lat, ai, ao, cost, notes in rows:
        print(f"| {mid} | {p} | {lat} | {ai}/{ao} | {cost} | {'; '.join(notes) or '-'} |")


if __name__ == "__main__":
    main(sys.argv[1:] or CANDIDATES)
