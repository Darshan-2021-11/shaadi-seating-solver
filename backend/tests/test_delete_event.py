import json

import pytest

from api.delete_event import handler
from fakes import make_http_event
from test_add_constraint import create, import_guests, post


def delete(event_id, token):
    headers = {"x-edit-token": token} if token else {}
    ev = make_http_event(
        "DELETE", f"/events/{event_id}", path_params={"eventId": event_id}, headers=headers
    )
    r = handler(ev, None)
    return r["statusCode"], json.loads(r["body"])


def event_keys(repo, event_id):
    return sorted(sk for (pk, sk) in repo.items if pk == "EVENT#" + event_id)


@pytest.fixture
def full_event(repo):
    event_id, token = create(repo)
    ids = import_guests(event_id, token)
    uncles = [ids["Ramesh Mama"], ids["Suresh Mama"]]
    friends = [ids["Pinky Sharma"], ids["Riya Verma"]]
    assert post(event_id, token, {"kind": "APART", "guestIds": uncles})[0] == 201
    assert post(event_id, token, {"kind": "TOGETHER", "guestIds": friends})[0] == 201
    repo.put_solve(event_id, {"PK": "EVENT#" + event_id, "SK": "SOLVE#r1", "runId": "r1"})
    return event_id, token


def test_delete_200_removes_all_items_then_404(repo, full_event, capsys):
    event_id, token = full_event
    sks = event_keys(repo, event_id)
    assert len(sks) == 5
    assert sum(sk.startswith("CON#") for sk in sks) == 2
    assert {"META", "GUESTS", "SOLVE#r1"} <= set(sks)
    other_id, _ = create(repo)
    capsys.readouterr()

    status, body = delete(event_id, token)
    assert status == 200 and body == {"deleted": event_id}
    assert event_keys(repo, event_id) == []
    assert event_keys(repo, other_id) == ["META"]
    out = capsys.readouterr().out
    logs = [json.loads(x) for x in out.splitlines()]
    assert any(x["event"] == "event_deleted" and x["itemCount"] == 5 for x in logs)
    assert "Ramesh" not in out

    status, body = delete(event_id, token)
    assert status == 404 and body["error"]["code"] == "NOT_FOUND"


def test_delete_without_token_401(repo, full_event):
    event_id, _ = full_event
    status, body = delete(event_id, None)
    assert status == 401 and body["error"]["code"] == "UNAUTHORIZED"
    assert len(event_keys(repo, event_id)) == 5


def test_delete_wrong_token_401_nothing_deleted(repo, full_event):
    event_id, _ = full_event
    status, body = delete(event_id, "wrong")
    assert status == 401 and body["error"]["code"] == "UNAUTHORIZED"
    assert len(event_keys(repo, event_id)) == 5


def test_delete_unknown_event_404_before_token(repo):
    status, body = delete("nope", None)
    assert status == 404 and body["error"]["code"] == "NOT_FOUND"


def test_delete_more_than_25_items(repo, full_event):
    event_id, token = full_event
    for i in range(40):
        repo.put_solve(event_id, {"PK": "EVENT#" + event_id, "SK": f"SOLVE#x{i:03d}"})
    assert len(event_keys(repo, event_id)) == 45
    assert delete(event_id, token)[0] == 200
    assert event_keys(repo, event_id) == []


class _Client:
    def __init__(self, table) -> None:
        self.table = table
        self.batches: list[list[dict]] = []
        self.left_once = False

    def batch_write_item(self, RequestItems):
        (name, reqs), = RequestItems.items()
        assert name == "t" and len(reqs) <= 25
        keys = [r["DeleteRequest"]["Key"] for r in reqs]
        self.batches.append(keys)
        if not self.left_once and len(reqs) > 1:
            # Leave the last request unprocessed once, to exercise the retry.
            self.left_once = True
            done, left = reqs[:-1], reqs[-1:]
            self.table.remove([r["DeleteRequest"]["Key"] for r in done])
            return {"UnprocessedItems": {name: left}}
        self.table.remove(keys)
        return {"UnprocessedItems": {}}


class _Meta:
    def __init__(self, client) -> None:
        self.client = client


class _Table:
    name = "t"

    def __init__(self, n_items: int) -> None:
        self.keys = [{"PK": "EVENT#e1", "SK": "META"}, {"PK": "EVENT#e1", "SK": "GUESTS"}]
        self.keys += [{"PK": "EVENT#e1", "SK": f"CON#c{i:03d}"} for i in range(n_items - 2)]
        self.keys.sort(key=lambda k: k["SK"])
        self.meta = _Meta(_Client(self))
        self.queries: list[dict] = []

    def remove(self, keys):
        for k in keys:
            self.keys.remove(k)

    def query(self, **kwargs):
        self.queries.append(kwargs)
        start = kwargs.get("ExclusiveStartKey")
        i = self.keys.index(start) + 1 if start else 0
        page = self.keys[i : i + 10]
        resp = {"Items": [dict(k) for k in page]}
        if i + 10 < len(self.keys):
            resp["LastEvaluatedKey"] = page[-1]
        return resp


def test_repo_delete_event_paginates_chunks_retries_meta_last(monkeypatch):
    import api.repo
    from api.repo import Repo

    monkeypatch.setattr(api.repo.time, "sleep", lambda s: None)
    table = _Table(60)
    assert Repo(table).delete_event("e1") == 60
    assert table.keys == []
    assert len(table.queries) == 6
    assert table.queries[0]["ProjectionExpression"] == "PK, SK"
    batches = table.meta.client.batches
    assert all(len(b) <= 25 for b in batches)
    assert batches[-1] == [{"PK": "EVENT#e1", "SK": "META"}]
    assert all(k["SK"] != "META" for b in batches[:-1] for k in b)
    assert len(batches) == 5  # 25, retry of 1, 25, 8, META


def test_repo_delete_event_empty():
    from api.repo import Repo

    table = _Table(2)
    table.keys = []
    assert Repo(table).delete_event("e1") == 0
    assert table.meta.client.batches == []
