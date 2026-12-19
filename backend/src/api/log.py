"""Structured JSON logging (ARCHITECTURE.md §10). Never log names, CSV text or tokens."""

import json
from datetime import UTC, datetime


def now_iso() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def log_event(event: str, level: str = "INFO", **fields) -> None:
    line = {"level": level, "event": event, "ts": now_iso(), **fields}
    print(json.dumps(line, separators=(",", ":"), default=str), flush=True)
