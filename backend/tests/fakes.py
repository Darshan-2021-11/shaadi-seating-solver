"""In-memory fakes for handler tests."""

import copy
import json
import uuid

from api.repo import PREVIEW_STATUSES, ConditionalCheckFailed, event_pk, problem_from_items


class FakeRepo:
    """Same public methods and return shapes as api.repo.Repo, backed by a dict."""

    def __init__(self) -> None:
        self.items: dict[tuple[str, str], dict] = {}

    def _put_new(self, item: dict) -> None:
        key = (item["PK"], item["SK"])
        if key in self.items:
            raise ConditionalCheckFailed(f"item exists: {key}")
        self.items[key] = copy.deepcopy(item)

    def _get(self, pk: str, sk: str) -> dict | None:
        item = self.items.get((pk, sk))
        return copy.deepcopy(item) if item is not None else None

    def put_event(self, item: dict) -> None:
        self._put_new(item)

    def get_event_meta(self, event_id: str) -> dict | None:
        return self._get(event_pk(event_id), "META")

    def get_event_items(self, event_id: str):
        pk = event_pk(event_id)
        meta = self._get(pk, "META")
        guests = self._get(pk, "GUESTS")
        cons = [
            copy.deepcopy(v)
            for (p, sk), v in self.items.items()
            if p == pk and sk.startswith("CON#")
        ]
        cons.sort(key=lambda c: (c.get("createdAt", ""), c.get("constraintId", "")))
        return meta, guests, cons

    def put_guests(self, event_id: str, item: dict, guest_count: int) -> None:
        self._put_new(item)
        meta = self.items.get((event_pk(event_id), "META"))
        if meta is not None:
            meta["guestCount"] = guest_count

    def update_guests(
        self, event_id: str, fields: dict, expected_version: int, guest_count: int
    ) -> None:
        item = self.items.get((event_pk(event_id), "GUESTS"))
        if item is None or int(item.get("version") or 0) != expected_version:
            raise ConditionalCheckFailed("guest list version changed")
        item.update(copy.deepcopy(fields))
        item["version"] = expected_version + 1
        meta = self.items.get((event_pk(event_id), "META"))
        if meta is not None:
            meta["guestCount"] = guest_count

    def delete_constraints(self, event_id: str, constraint_ids: list[str]) -> list[str]:
        return [c for c in constraint_ids if self.delete_constraint(event_id, c)]

    def update_tables(
        self, event_id, tables, last_table_num, expected_tables, expected_guest_count,
        expected_constraint_count,
    ) -> None:
        meta = self.items.get((event_pk(event_id), "META"))
        if (
            meta is None
            or meta["tables"] != expected_tables
            or meta.get("guestCount") != expected_guest_count
            or meta.get("constraintCount") != expected_constraint_count
        ):
            raise ConditionalCheckFailed("hall changed")
        meta["tables"] = copy.deepcopy(tables)
        meta["lastTableNum"] = last_table_num

    def put_constraint(self, event_id: str, item: dict) -> None:
        self._put_new(item)
        meta = self.items.get((event_pk(event_id), "META"))
        if meta is not None:
            meta["constraintCount"] = meta.get("constraintCount", 0) + 1

    def delete_constraint(self, event_id: str, constraint_id: str) -> bool:
        key = (event_pk(event_id), "CON#" + constraint_id)
        if key not in self.items:
            return False
        del self.items[key]
        meta = self.items.get((event_pk(event_id), "META"))
        if meta is not None:
            meta["constraintCount"] = meta.get("constraintCount", 0) - 1
        return True

    def set_event_expiry(self, event_id: str, end_date: str, expires: int) -> int:
        pk = event_pk(event_id)
        keys = [k for k in self.items if k[0] == pk]
        for k in keys:
            self.items[k]["expiresAt"] = expires
            if k[1] == "META":
                self.items[k]["endDate"] = end_date
        return len(keys)

    def delete_event(self, event_id: str) -> int:
        pk = event_pk(event_id)
        keys = [k for k in self.items if k[0] == pk]
        for k in sorted(keys, key=lambda k: k[1] == "META"):
            del self.items[k]
        return len(keys)

    def put_solve(self, event_id: str, item: dict) -> None:
        self._put_new(item)

    def update_solve(self, event_id: str, run_id: str, fields: dict) -> None:
        item = self.items.get((event_pk(event_id), "SOLVE#" + run_id))
        if item is None:
            raise ConditionalCheckFailed("solve does not exist")
        item.update(copy.deepcopy(fields))

    def get_solve(self, event_id: str, run_id: str) -> dict | None:
        return self._get(event_pk(event_id), "SOLVE#" + run_id)

    def get_latest_solve(self, event_id: str) -> dict | None:
        pk = event_pk(event_id)
        sks = sorted(sk for (p, sk) in self.items if p == pk and sk.startswith("SOLVE#"))
        sks = [sk for sk in sks if self.items[(pk, sk)].get("status") not in PREVIEW_STATUSES]
        return self._get(pk, sks[-1]) if sks else None

    def get_running_solve(self, event_id: str) -> dict | None:
        pk = event_pk(event_id)
        sks = sorted((sk for (p, sk) in self.items if p == pk and sk.startswith("SOLVE#")),
                     reverse=True)
        for sk in sks:
            if self.items[(pk, sk)].get("status") == "RUNNING":
                return self._get(pk, sk)
        return None

    def get_latest_live_solve(self, event_id: str) -> dict | None:
        pk = event_pk(event_id)
        sks = sorted((sk for (p, sk) in self.items if p == pk and sk.startswith("SOLVE#")),
                     reverse=True)
        for sk in sks:
            if self.items[(pk, sk)].get("status") in ("DONE", "RUNNING"):
                return self._get(pk, sk)
        return None

    def set_view_token_hash(self, event_id: str, token_hash: str) -> None:
        item = self.items.get((event_pk(event_id), "META"))
        if item is None:
            raise ConditionalCheckFailed("event does not exist")
        item["viewTokenHash"] = token_hash

    def load_problem(self, event_id: str):
        return problem_from_items(*self.get_event_items(event_id))


class FakeSfn:
    """Records start_execution calls. Set fail = True to make it raise."""

    def __init__(self) -> None:
        self.calls: list[dict] = []
        self.fail = False

    def start_execution(self, **kwargs) -> dict:
        if self.fail:
            raise RuntimeError("FakeSfn failure")
        self.calls.append(kwargs)
        return {
            "executionArn": "arn:aws:states:ap-south-1:000000000000:execution:fake-solve:"
            + kwargs.get("name", "")
        }


def make_http_event(
    method: str,
    path: str,
    path_params: dict | None = None,
    body=None,
    headers: dict | None = None,
    raw_body: str | None = None,
    is_base64: bool = False,
) -> dict:
    """HTTP API payload 2.0 event. `body` is JSON-encoded; `raw_body` is sent as is."""
    if raw_body is not None:
        text = raw_body
    elif body is not None:
        text = json.dumps(body)
    else:
        text = None
    return {
        "version": "2.0",
        "routeKey": f"{method} {path}",
        "rawPath": path,
        "headers": {k.lower(): v for k, v in (headers or {}).items()},
        "pathParameters": path_params,
        "body": text,
        "isBase64Encoded": is_base64,
        "requestContext": {
            "http": {"method": method, "path": path},
            "requestId": str(uuid.uuid4()),
        },
    }
