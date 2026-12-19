import json

from api.set_warmth import handler
from fakes import make_http_event
from test_get_event import create


class FakeTable:
    """Applies `SET tables[i].warmth = :w` guarded by `tables[i].id = :tid` to a FakeRepo."""

    def __init__(self, repo) -> None:
        self.repo = repo
        self.calls: list[dict] = []

    def update_item(self, **kw):
        self.calls.append(kw)
        item = self.repo.items[(kw["Key"]["PK"], kw["Key"]["SK"])]
        index = int(kw["UpdateExpression"].split("[")[1].split("]")[0])
        assert item["tables"][index]["id"] == kw["ExpressionAttributeValues"][":tid"]
        item["tables"][index]["warmth"] = kw["ExpressionAttributeValues"][":w"]


def post(repo, event_id, table_id, token, body):
    repo.table = FakeTable(repo)
    headers = {"x-edit-token": token} if token else {}
    ev = make_http_event(
        "POST",
        f"/events/{event_id}/tables/{table_id}/warmth",
        path_params={"eventId": event_id, "tableId": table_id},
        body=body,
        headers=headers,
    )
    r = handler(ev, None)
    return r["statusCode"], json.loads(r["body"])


def test_toggle_200(repo, capsys):
    eid, token = create(repo)
    tid = repo.get_event_meta(eid)["tables"][0]["id"]
    capsys.readouterr()
    status, body = post(repo, eid, tid, token, {"warmth": "neutral"})
    assert status == 200
    assert body["event"]["tables"][0]["warmth"] == "neutral"
    call = repo.table.calls[0]
    assert call["UpdateExpression"] == "SET tables[0].warmth = :w"
    assert call["ConditionExpression"] == "tables[0].id = :tid"
    logs = [json.loads(x) for x in capsys.readouterr().out.splitlines()]
    assert any(x["event"] == "warmth_changed" and x["warmth"] == "neutral" for x in logs)
    status, body = post(repo, eid, tid, token, {"warmth": "warm"})
    assert status == 200 and body["event"]["tables"][0]["warmth"] == "warm"


def test_unknown_table_404(repo):
    eid, token = create(repo)
    status, body = post(repo, eid, "t_nope", token, {"warmth": "warm"})
    assert status == 404 and body["error"]["code"] == "NOT_FOUND"


def test_unknown_event_404(repo):
    status, body = post(repo, "nope", "t1", None, {"warmth": "warm"})
    assert status == 404


def test_bad_warmth_422(repo):
    eid, token = create(repo)
    tid = repo.get_event_meta(eid)["tables"][0]["id"]
    status, body = post(repo, eid, tid, token, {"warmth": "tropical"})
    assert status == 422 and body["error"]["code"] == "INVALID_EVENT"


def test_draughty_allowed_and_back(repo):
    eid, token = create(repo)
    tid = repo.get_event_meta(eid)["tables"][0]["id"]
    status, body = post(repo, eid, tid, token, {"warmth": "draughty"})
    assert status == 200 and body["event"]["tables"][0]["warmth"] == "draughty"
    status, body = post(repo, eid, tid, token, {"warmth": "warm"})
    assert status == 200 and body["event"]["tables"][0]["warmth"] == "warm"


def test_no_token_401(repo):
    eid, _ = create(repo)
    tid = repo.get_event_meta(eid)["tables"][0]["id"]
    status, body = post(repo, eid, tid, None, {"warmth": "neutral"})
    assert status == 401 and body["error"]["code"] == "UNAUTHORIZED"
    assert repo.get_event_meta(eid)["tables"][0]["warmth"] == "warm"
