import json
from pathlib import Path

import pytest
from botocore.exceptions import ClientError

from api import bedrock_parse
from api.create_event import handler as create_handler
from api.import_guests import handler as import_handler
from api.parse_constraints import handler
from fakes import make_http_event

ROOT = Path(__file__).resolve().parents[2]
FIXTURE_CSV = (ROOT / "demo" / "fixtures" / "sharma-verma-wedding.csv").read_text()
HALL = json.loads((ROOT / "demo" / "fixtures" / "hall-demo.json").read_text())


class StubBedrock:
    def __init__(self, text=None, errors=()):
        self.text = text
        self.errors = list(errors)
        self.calls = []

    def converse(self, **kw):
        self.calls.append(kw)
        if self.errors:
            raise self.errors.pop(0)
        return {
            "output": {"message": {"content": [{"text": self.text}]}},
            "usage": {"inputTokens": 100, "outputTokens": 20},
        }


def cerr(code):
    return ClientError({"Error": {"Code": code, "Message": "x"}}, "Converse")


@pytest.fixture(autouse=True)
def _reset(monkeypatch):
    monkeypatch.setattr(bedrock_parse.time, "sleep", lambda s: None)
    yield
    bedrock_parse.set_client(None)


def create(repo):
    r = create_handler(make_http_event("POST", "/events", body=HALL), None)
    b = json.loads(r["body"])
    return b["eventId"], b["editToken"]


def import_guests(event_id, token):
    ev = make_http_event(
        "POST",
        f"/events/{event_id}/guests",
        path_params={"eventId": event_id},
        body={"csv": FIXTURE_CSV},
        headers={"x-edit-token": token},
    )
    r = import_handler(ev, None)
    assert r["statusCode"] == 201
    return {g["name"]: g["id"] for g in json.loads(r["body"])["guests"]}


def post(event_id, token, body):
    headers = {"x-edit-token": token} if token else {}
    ev = make_http_event(
        "POST",
        f"/events/{event_id}/constraints/parse",
        path_params={"eventId": event_id},
        body=body,
        headers=headers,
    )
    r = handler(ev, None)
    return r["statusCode"], json.loads(r["body"])


@pytest.fixture
def ready(repo):
    event_id, token = create(repo)
    return event_id, token, import_guests(event_id, token)


def rules_json(rules, unmatched=()):
    return json.dumps({"rules": rules, "unmatched": list(unmatched)})


def test_happy_path(repo, ready, capsys):
    eid, tok, ids = ready
    a, b = ids["Ramesh Mama"], ids["Suresh Mama"]
    stub = StubBedrock("```json\n" + rules_json([{"kind": "APART", "guestIds": [a, b]}]) + "\n```")
    bedrock_parse.set_client(stub)
    status, body = post(eid, tok, {"text": "keep the mamas apart"})
    assert status == 200
    assert body["proposals"] == [
        {
            "kind": "APART",
            "guestIds": [a, b],
            "tableId": None,
            "summary": "Keep apart: Ramesh Mama and Suresh Mama",
        }
    ]
    assert body["unmatched"] == []
    call = stub.calls[0]
    assert call["inferenceConfig"] == {"maxTokens": 800, "temperature": 0}
    assert f"{a}|Ramesh Mama|Ramesh Sharma family" in call["messages"][0]["content"][0]["text"]
    out = capsys.readouterr().out
    assert "Ramesh" not in out and "mamas" not in out
    assert "parse_model_call" in out and '"inputTokens":100' in out
    assert repo.load_problem(eid).constraints == ()


def test_unknown_names_unmatched_dupes_self_pairs_and_pin_dropped(repo, ready):
    eid, tok, ids = ready
    a, b = ids["Ramesh Mama"], ids["Suresh Mama"]
    text = rules_json(
        [
            {"kind": "APART", "guestIds": [a, b]},
            {"kind": "APART", "guestIds": [b, a]},
            {"kind": "TOGETHER", "guestIds": [a, a]},
            {"kind": "TOGETHER", "guestIds": [a, "g999"]},
            {"kind": "PIN", "guestIds": [a], "tableId": "t01"},
        ],
        ["Bunty Chacha", 7, ""],
    )
    bedrock_parse.set_client(StubBedrock(text))
    status, body = post(eid, tok, {"text": "x"})
    assert status == 200
    assert len(body["proposals"]) == 1
    assert body["unmatched"] == ["Bunty Chacha", "an unknown guest"]


@pytest.mark.parametrize(
    "raw",
    [
        "not json at all",
        "[1,2]",
        '{"rules": "x"}',
        '{"rules":[{"kind":"APART","guestIds":["g001"]}]}',
    ],
)
def test_malformed_output_502(repo, ready, raw):
    eid, tok, _ = ready
    bedrock_parse.set_client(StubBedrock(raw))
    status, body = post(eid, tok, {"text": "x"})
    assert status == 502 and body["error"]["code"] == "PARSE_FAILED"
    assert raw not in json.dumps(body)


@pytest.mark.parametrize("code", ["AccessDeniedException", "ThrottlingException"])
def test_unavailable_503(repo, ready, code):
    eid, tok, _ = ready
    stub = StubBedrock("{}", errors=[cerr(code), cerr(code)])
    bedrock_parse.set_client(stub)
    status, body = post(eid, tok, {"text": "x"})
    assert status == 503 and body["error"]["code"] == "AI_UNAVAILABLE"


def test_throttle_retried_once(repo, ready):
    eid, tok, _ = ready
    stub = StubBedrock(rules_json([]), errors=[cerr("ThrottlingException")])
    bedrock_parse.set_client(stub)
    status, body = post(eid, tok, {"text": "x"})
    assert status == 200 and len(stub.calls) == 2
    assert body == {"proposals": [], "unmatched": []}


def test_other_model_error_502(repo, ready):
    eid, tok, _ = ready
    bedrock_parse.set_client(StubBedrock("{}", errors=[cerr("ValidationException")]))
    status, body = post(eid, tok, {"text": "x"})
    assert status == 502 and body["error"]["code"] == "PARSE_FAILED"


@pytest.mark.parametrize("text", ["", "   ", "a" * 501, 5, None])
def test_invalid_text_422(repo, ready, text):
    eid, tok, _ = ready
    stub = StubBedrock(rules_json([]))
    bedrock_parse.set_client(stub)
    status, body = post(eid, tok, {"text": text})
    assert status == 422 and body["error"]["code"] == "INVALID_TEXT"
    assert stub.calls == []


def test_500_chars_ok(repo, ready):
    eid, tok, _ = ready
    bedrock_parse.set_client(StubBedrock(rules_json([])))
    assert post(eid, tok, {"text": "a" * 500})[0] == 200


def test_401(repo, ready):
    eid, _, _ = ready
    assert post(eid, "wrong", {"text": "x"})[0] == 401
    assert post(eid, None, {"text": "x"})[0] == 401


def test_404(repo):
    status, body = post("nope", "t", {"text": "x"})
    assert status == 404 and body["error"]["code"] == "NOT_FOUND"


def test_409_before_import(repo):
    eid, tok = create(repo)
    bedrock_parse.set_client(StubBedrock(rules_json([])))
    status, body = post(eid, tok, {"text": "x"})
    assert status == 409 and body["error"]["code"] == "GUESTS_NOT_IMPORTED"
