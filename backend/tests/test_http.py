import base64
import json
from decimal import Decimal

import pytest

from api.http import (
    ApiError,
    error_response,
    handle_errors,
    hash_token,
    parse_json_body,
    require_token,
    status_for,
    to_jsonable,
)
from fakes import make_http_event
from seating.errors import ValidationError


def test_body_none_is_empty_object():
    assert parse_json_body(make_http_event("POST", "/events")) == {}
    assert parse_json_body(make_http_event("POST", "/events", raw_body="")) == {}


def test_bad_json_is_400():
    with pytest.raises(ApiError) as e:
        parse_json_body(make_http_event("POST", "/events", raw_body="{nope"))
    assert (e.value.status, e.value.code) == (400, "BAD_REQUEST")


def test_non_object_is_400():
    with pytest.raises(ApiError) as e:
        parse_json_body(make_http_event("POST", "/events", raw_body="[1, 2]"))
    assert (e.value.status, e.value.code) == (400, "BAD_REQUEST")


def test_too_large_is_413():
    raw = '{"a":"' + "x" * (200_001 - 8) + '"}'
    assert len(raw.encode()) == 200_001
    with pytest.raises(ApiError) as e:
        parse_json_body(make_http_event("POST", "/events", raw_body=raw))
    assert (e.value.status, e.value.code) == (413, "PAYLOAD_TOO_LARGE")


def test_exactly_max_is_ok():
    raw = '{"a":"' + "x" * (200_000 - 8) + '"}'
    assert parse_json_body(make_http_event("POST", "/events", raw_body=raw))["a"]


def test_base64_body():
    raw = base64.b64encode(json.dumps({"name": "Shaadi"}).encode()).decode()
    ev = make_http_event("POST", "/events", raw_body=raw, is_base64=True)
    assert parse_json_body(ev) == {"name": "Shaadi"}


def test_to_jsonable_decimal():
    out = to_jsonable({"a": Decimal("3"), "b": [Decimal("1.5")], "c": {"z", "a"}, "d": (1,)})
    assert out == {"a": 3, "b": [1.5], "c": ["a", "z"], "d": [1]}
    assert isinstance(out["a"], int)
    json.dumps(out)


def test_require_token_ok():
    meta = {"editTokenHash": hash_token("secret-token")}
    require_token(make_http_event("GET", "/x", headers={"X-Edit-Token": "secret-token"}), meta)


@pytest.mark.parametrize("headers", [None, {"x-edit-token": "wrong"}, {"x-edit-token": ""}])
def test_require_token_missing_or_wrong(headers):
    meta = {"editTokenHash": hash_token("secret-token")}
    with pytest.raises(ApiError) as e:
        require_token(make_http_event("GET", "/x", headers=headers), meta)
    assert (e.value.status, e.value.code) == (401, "UNAUTHORIZED")


def test_status_for():
    assert status_for("GUESTS_NOT_IMPORTED") == 409
    assert status_for("INVALID_EVENT") == 422
    assert status_for("SOLVER_START_FAILED") == 500


def test_error_response_envelope():
    r = error_response(404, "NOT_FOUND", "Event not found")
    assert r["statusCode"] == 404
    assert r["headers"] == {"content-type": "application/json"}
    assert json.loads(r["body"]) == {"error": {"code": "NOT_FOUND", "message": "Event not found"}}


def test_handle_errors_maps_exceptions(capsys):
    @handle_errors("TEST /x")
    def boom(event, context):
        raise event

    r = boom(ValidationError("DUPLICATE_CONSTRAINT", "dup"), None)
    assert r["statusCode"] == 409
    r = boom(RuntimeError("secret detail"), None)
    assert r["statusCode"] == 500
    body = json.loads(r["body"])
    assert body == {"error": {"code": "INTERNAL", "message": "Something went wrong"}}
    lines = [json.loads(x) for x in capsys.readouterr().out.splitlines()]
    assert lines[0]["level"] == "WARN" and lines[0]["route"] == "TEST /x"
    assert lines[1]["level"] == "ERROR" and "traceback" in lines[1]
