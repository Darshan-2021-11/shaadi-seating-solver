import json

import pytest

from api.delete_constraint import handler
from fakes import make_http_event
from test_add_constraint import create, import_guests, post


def delete(event_id, constraint_id, token):
    headers = {"x-edit-token": token} if token else {}
    ev = make_http_event(
        "DELETE",
        f"/events/{event_id}/constraints/{constraint_id}",
        path_params={"eventId": event_id, "constraintId": constraint_id},
        headers=headers,
    )
    r = handler(ev, None)
    return r["statusCode"], json.loads(r["body"])


@pytest.fixture
def with_rule(repo):
    event_id, token = create(repo)
    ids = import_guests(event_id, token)
    pair = [ids["Ramesh Mama"], ids["Suresh Mama"]]
    status, body = post(event_id, token, {"kind": "APART", "guestIds": pair})
    assert status == 201
    return event_id, token, body["constraint"]["id"], pair


def test_delete_200_then_404(repo, with_rule, capsys):
    event_id, token, cid, _ = with_rule
    capsys.readouterr()
    status, body = delete(event_id, cid, token)
    assert status == 200 and body == {"deleted": cid}
    assert ("EVENT#" + event_id, "CON#" + cid) not in repo.items
    assert repo.get_event_meta(event_id)["constraintCount"] == 0
    logs = [json.loads(x) for x in capsys.readouterr().out.splitlines()]
    assert any(x["event"] == "constraint_deleted" and x["constraintId"] == cid for x in logs)

    status, body = delete(event_id, cid, token)
    assert status == 404 and body["error"]["code"] == "NOT_FOUND"


def test_delete_then_re_add_same_pair_201(with_rule):
    event_id, token, cid, pair = with_rule
    assert delete(event_id, cid, token)[0] == 200
    status, _ = post(event_id, token, {"kind": "APART", "guestIds": pair})
    assert status == 201


def test_delete_without_token_401(repo, with_rule):
    event_id, _, cid, _ = with_rule
    status, body = delete(event_id, cid, None)
    assert status == 401 and body["error"]["code"] == "UNAUTHORIZED"
    assert ("EVENT#" + event_id, "CON#" + cid) in repo.items


def test_delete_wrong_token_401(with_rule):
    event_id, _, cid, _ = with_rule
    status, body = delete(event_id, cid, "wrong")
    assert status == 401 and body["error"]["code"] == "UNAUTHORIZED"


def test_delete_unknown_event_404_before_token(repo):
    status, body = delete("nope", "c_000000000000", None)
    assert status == 404 and body["error"]["code"] == "NOT_FOUND"


def test_delete_keeps_stored_solves(repo, with_rule):
    event_id, token, cid, _ = with_rule
    solve = {"PK": "EVENT#" + event_id, "SK": "SOLVE#r1", "runId": "r1", "status": "DONE"}
    repo.put_solve(event_id, solve)
    assert delete(event_id, cid, token)[0] == 200
    assert repo.get_solve(event_id, "r1") == solve


class _Table:
    def __init__(self, missing: bool) -> None:
        self.missing = missing
        self.calls: list[tuple[str, dict]] = []

    def delete_item(self, **kwargs):
        from botocore.exceptions import ClientError

        self.calls.append(("delete_item", kwargs))
        if self.missing:
            raise ClientError(
                {"Error": {"Code": "ConditionalCheckFailedException"}}, "DeleteItem"
            )
        return {}

    def update_item(self, **kwargs):
        self.calls.append(("update_item", kwargs))
        return {}


def test_repo_delete_constraint_calls():
    from api.repo import Repo

    table = _Table(missing=False)
    assert Repo(table).delete_constraint("e1", "c_1") is True
    (op1, del_kw), (op2, upd_kw) = table.calls
    assert op1 == "delete_item" and del_kw["Key"] == {"PK": "EVENT#e1", "SK": "CON#c_1"}
    assert del_kw["ConditionExpression"] == "attribute_exists(PK)"
    assert op2 == "update_item" and upd_kw["ExpressionAttributeValues"] == {":minus": -1}

    table = _Table(missing=True)
    assert Repo(table).delete_constraint("e1", "c_1") is False
    assert [c[0] for c in table.calls] == ["delete_item"]
