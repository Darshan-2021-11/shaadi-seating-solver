"""HTTP helpers for API Gateway HTTP API (payload 2.0) handlers (ARCHITECTURE.md §6)."""

import base64
import functools
import hashlib
import hmac
import json
import time
import traceback
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from api.log import log_event
from seating.errors import ValidationError


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(code, message)
        self.status = status
        self.code = code
        self.message = message


STATUS_BY_CODE: dict[str, int] = {
    "BAD_REQUEST": 400,
    "UNAUTHORIZED": 401,
    "NOT_FOUND": 404,
    "GUESTS_ALREADY_IMPORTED": 409,
    "GUESTS_NOT_IMPORTED": 409,
    "DUPLICATE_CONSTRAINT": 409,
    "CONFLICT": 409,
    "PAYLOAD_TOO_LARGE": 413,
    "INTERNAL": 500,
    "SOLVER_START_FAILED": 500,
}


def status_for(code: str) -> int:
    return STATUS_BY_CODE.get(code, 422)


def to_jsonable(obj):
    if isinstance(obj, Decimal):
        return int(obj) if obj == obj.to_integral_value() else float(obj)
    if isinstance(obj, dict):
        return {k: to_jsonable(v) for k, v in obj.items()}
    if isinstance(obj, list | tuple):
        return [to_jsonable(v) for v in obj]
    if isinstance(obj, set | frozenset):
        return sorted(to_jsonable(v) for v in obj)
    return obj


def json_response(status: int, body: dict) -> dict:
    return {
        "statusCode": status,
        "headers": {"content-type": "application/json"},
        "body": json.dumps(to_jsonable(body), ensure_ascii=False),
    }


def error_response(status: int, code: str, message: str) -> dict:
    return json_response(status, {"error": {"code": code, "message": message}})


def parse_json_body(event: dict, max_bytes: int = 200_000) -> dict:
    raw = event.get("body")
    if raw is None or raw == "":
        return {}
    if event.get("isBase64Encoded"):
        try:
            data = base64.b64decode(raw, validate=True)
        except ValueError as exc:
            raise ApiError(400, "BAD_REQUEST", "Body is not valid base64") from exc
    else:
        data = raw.encode("utf-8") if isinstance(raw, str) else raw
    if len(data) > max_bytes:
        raise ApiError(413, "PAYLOAD_TOO_LARGE", f"Body is larger than {max_bytes} bytes")
    try:
        body = json.loads(data)
    except (ValueError, UnicodeDecodeError) as exc:
        raise ApiError(400, "BAD_REQUEST", "Body is not valid JSON") from exc
    if not isinstance(body, dict):
        raise ApiError(400, "BAD_REQUEST", "Body must be a JSON object")
    return body


def path_param(event: dict, name: str) -> str:
    value = (event.get("pathParameters") or {}).get(name)
    if not value:
        raise ApiError(400, "BAD_REQUEST", f"Missing path parameter {name}")
    return value


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def require_token(event: dict, meta: dict) -> None:
    token = (event.get("headers") or {}).get("x-edit-token")
    stored = meta.get("editTokenHash")
    if (
        not isinstance(token, str)
        or not token
        or not isinstance(stored, str)
        or not hmac.compare_digest(hash_token(token), stored)
    ):
        raise ApiError(401, "UNAUTHORIZED", "Missing or invalid edit token")


def require_read_access(event: dict, meta: dict) -> None:
    """Read routes (R2 F4): the edit token or the read-only x-view-token."""
    headers = event.get("headers") or {}
    token = headers.get("x-view-token")
    stored = meta.get("viewTokenHash")
    if (
        isinstance(token, str)
        and token
        and isinstance(stored, str)
        and hmac.compare_digest(hash_token(token), stored)
    ):
        return
    require_token(event, meta)


def expires_at(days: int = 30) -> int:
    return int(time.time()) + days * 86400


IST = timezone(timedelta(hours=5, minutes=30))
GRACE_DAYS = 7


def expires_at_for_end_date(end_date: date) -> int:
    """End of end_date (23:59:59 IST) plus 7 days, as epoch seconds (R2 F7)."""
    end = datetime(end_date.year, end_date.month, end_date.day, 23, 59, 59, tzinfo=IST)
    return int(end.timestamp()) + GRACE_DAYS * 86400


def item_expires_at(meta: dict | None) -> int:
    """expiresAt for a new item of an existing event: the event's own value, so later writes
    never shorten or extend the deletion date. Falls back to 30 days for legacy events."""
    if meta and meta.get("expiresAt") is not None:
        return int(meta["expiresAt"])
    return expires_at()


def _failed(route: str, status: int, code: str, message: str, tb: str | None = None) -> dict:
    fields = {"status": status, "code": code, "route": route}
    if status >= 500:
        fields["traceback"] = tb
    log_event("request_failed", level="ERROR" if status >= 500 else "WARN", **fields)
    return error_response(status, code, message)


def handle_errors(route: str):
    def decorator(fn):
        @functools.wraps(fn)
        def wrapper(event, context):
            try:
                return fn(event, context)
            except ApiError as exc:
                tb = traceback.format_exc() if exc.status >= 500 else None
                return _failed(route, exc.status, exc.code, exc.message, tb)
            except ValidationError as exc:
                status = status_for(exc.code)
                tb = traceback.format_exc() if status >= 500 else None
                return _failed(route, status, exc.code, exc.message, tb)
            except Exception:  # includes api.repo.ConditionalCheckFailed
                return _failed(
                    route, 500, "INTERNAL", "Something went wrong", traceback.format_exc()
                )

        return wrapper

    return decorator
