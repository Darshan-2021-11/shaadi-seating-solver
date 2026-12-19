"""Plain-English rules via Amazon Bedrock Converse (tasks/R2-FEATURES-CONTRACT.md F1).

Pure except for `call_model`, which uses the injectable Bedrock client. Guest names are sent
to Bedrock in ap-south-1 and never logged. Raw model text is never returned to the client.
"""

import json
import os
import re
import time

from api.http import ApiError
from api.log import log_event

DEFAULT_MODEL_ID = "apac.amazon.nova-lite-v1:0"
MAX_TOKENS = 800
TIMEOUT_S = 20

SYSTEM_PROMPT = (
    "You turn a wedding planner's seating requests into JSON rules. "
    "You are given guests as lines `id|name|household` and the table labels. "
    "Rule kinds: APART (two guests must not share a table) "
    "and TOGETHER (two guests must share a table). "
    "Requests may be English or Hinglish; guests may be called by nickname or partial name "
    "(for example 'Dadi' or 'Ramesh mama'). "
    "One sentence can hold several rules. Ignore anything that is not an APART or TOGETHER rule "
    "between two named guests (for example menu, music, seat numbers, pin to a table). "
    "Each rule names exactly two different guests. "
    "If a mentioned person matches no guest in the list, put the name as written in `unmatched` "
    "and do not invent an id. "
    "Reply with JSON only, no prose, in this shape: "
    '{"rules":[{"kind":"APART","guestIds":["g001","g002"]}],"unmatched":["name"]}'
)

_FAIL = "Could not understand the request. Try rewording it."


def build_user_prompt(guests, tables, text: str) -> str:
    lines = [f"{g.id}|{g.name}|{g.household or ''}" for g in guests]
    labels = ", ".join(t.label for t in tables)
    return "Guests:\n" + "\n".join(lines) + f"\n\nTables: {labels}\n\nRequest:\n{text}"


def extract_json(raw: str):
    s = (raw or "").strip()
    s = re.sub(r"^```(?:json)?\s*|\s*```$", "", s)
    try:
        return json.loads(s)
    except ValueError:
        pass
    a, b = s.find("{"), s.rfind("}")
    if a != -1 and b > a:
        try:
            return json.loads(s[a : b + 1])
        except ValueError:
            return None
    return None


def _clean_name(x) -> str | None:
    if not isinstance(x, str):
        return None
    x = " ".join(x.split())[:60]
    return x or None


def validate_output(raw: str, guests) -> tuple[list[dict], list[str]]:
    """Strict validation. Returns (proposals, unmatched). Raises ApiError 502 PARSE_FAILED."""
    data = extract_json(raw)
    if not isinstance(data, dict):
        raise ApiError(502, "PARSE_FAILED", _FAIL)
    rules = data.get("rules", [])
    unmatched_raw = data.get("unmatched", [])
    if not isinstance(rules, list) or not isinstance(unmatched_raw, list):
        raise ApiError(502, "PARSE_FAILED", _FAIL)
    by_id = {g.id: g for g in guests}
    unmatched: list[str] = []
    for u in unmatched_raw[:20]:
        n = _clean_name(u)
        if n and n not in unmatched:
            unmatched.append(n)
    proposals: list[dict] = []
    seen: set[tuple] = set()
    for rule in rules:
        if not isinstance(rule, dict):
            raise ApiError(502, "PARSE_FAILED", _FAIL)
        kind = rule.get("kind")
        ids = rule.get("guestIds")
        if kind not in ("APART", "TOGETHER"):
            continue  # PIN is not live yet; anything else is ignored
        if not isinstance(ids, list) or len(ids) != 2 or not all(isinstance(i, str) for i in ids):
            raise ApiError(502, "PARSE_FAILED", _FAIL)
        if any(i not in by_id for i in ids):
            if "an unknown guest" not in unmatched:
                unmatched.append("an unknown guest")
            continue
        if ids[0] == ids[1]:
            continue
        key = (kind, *sorted(ids))
        if key in seen:
            continue
        seen.add(key)
        a, b = by_id[ids[0]].name, by_id[ids[1]].name
        verb = "Keep apart" if kind == "APART" else "Seat together"
        proposals.append(
            {
                "kind": kind,
                "guestIds": list(ids),
                "tableId": None,
                "summary": f"{verb}: {a} and {b}",
            }
        )
    return proposals, unmatched


_client = None


def set_client(c) -> None:
    global _client
    _client = c


def get_client():
    global _client
    if _client is None:
        import boto3
        from botocore.config import Config

        _client = boto3.client(
            "bedrock-runtime",
            config=Config(read_timeout=TIMEOUT_S, connect_timeout=5, retries={"max_attempts": 1}),
        )
    return _client


_UNAVAILABLE_CODES = (
    "AccessDeniedException",
    "ThrottlingException",
    "TooManyRequestsException",
    "ServiceUnavailableException",
    "ModelNotReadyException",
    "ModelTimeoutException",
)


def call_model(client, model_id: str, system: str, user: str) -> tuple[str, dict, int]:
    """Converse call, one retry on throttling. Returns (text, usage, latency_ms)."""
    from botocore.exceptions import ClientError, ConnectTimeoutError, ReadTimeoutError

    unavailable = ApiError(503, "AI_UNAVAILABLE", "The AI helper is unavailable right now.")
    for attempt in (0, 1):
        t0 = time.monotonic()
        try:
            resp = client.converse(
                modelId=model_id,
                system=[{"text": system}],
                messages=[{"role": "user", "content": [{"text": user}]}],
                inferenceConfig={"maxTokens": MAX_TOKENS, "temperature": 0},
            )
        except ClientError as exc:
            code = exc.response.get("Error", {}).get("Code", "")
            if code in ("ThrottlingException", "TooManyRequestsException") and attempt == 0:
                time.sleep(0.5)
                continue
            if code in _UNAVAILABLE_CODES:
                log_event("parse_model_error", level="WARN", modelId=model_id, errorCode=code)
                raise unavailable from None
            log_event("parse_model_error", level="ERROR", modelId=model_id, errorCode=code)
            raise ApiError(502, "PARSE_FAILED", _FAIL) from None
        except (ReadTimeoutError, ConnectTimeoutError):
            raise unavailable from None
        latency = int((time.monotonic() - t0) * 1000)
        try:
            text = "".join(
                c.get("text", "")
                for c in resp["output"]["message"]["content"]
                if isinstance(c, dict)
            )
        except (KeyError, TypeError):
            raise ApiError(502, "PARSE_FAILED", _FAIL) from None
        return text, resp.get("usage", {}) or {}, latency
    raise unavailable


def model_id() -> str:
    return os.environ.get("PARSE_MODEL_ID") or DEFAULT_MODEL_ID
