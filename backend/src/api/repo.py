"""DynamoDB access. The only module that touches boto3 for DynamoDB."""

import os
import time

import boto3
from boto3.dynamodb.conditions import Key
from botocore.exceptions import ClientError

from api.http import to_jsonable
from seating.models import Problem, problem_from_dicts

BATCH_SIZE = 25
MAX_UNPROCESSED_RETRIES = 8


class ConditionalCheckFailed(Exception):
    pass


PREVIEW_STATUSES = ("PREVIEW", "ACCEPTED")


def event_pk(event_id: str) -> str:
    return "EVENT#" + event_id


def _conditional(fn, **kwargs):
    try:
        return fn(**kwargs)
    except ClientError as exc:
        if exc.response.get("Error", {}).get("Code") == "ConditionalCheckFailedException":
            raise ConditionalCheckFailed(str(exc)) from exc
        raise


def constraint_item_to_dict(item: dict) -> dict:
    return {
        "id": item["constraintId"],
        "kind": item["kind"],
        "guestIds": list(item["guestIds"]),
        "tableId": item.get("tableId"),
    }


class Repo:
    def __init__(self, table) -> None:
        self.table = table

    @classmethod
    def from_env(cls) -> "Repo":
        return cls(boto3.resource("dynamodb").Table(os.environ["TABLE_NAME"]))

    def put_event(self, item: dict) -> None:
        _conditional(
            self.table.put_item, Item=item, ConditionExpression="attribute_not_exists(PK)"
        )

    def get_event_meta(self, event_id: str) -> dict | None:
        resp = self.table.get_item(Key={"PK": event_pk(event_id), "SK": "META"})
        return resp.get("Item")

    def get_event_items(self, event_id: str) -> tuple[dict | None, dict | None, list[dict]]:
        kwargs = {
            "KeyConditionExpression": Key("PK").eq(event_pk(event_id)) & Key("SK").lt("SOLVE#"),
        }
        items: list[dict] = []
        while True:
            resp = self.table.query(**kwargs)
            items.extend(resp.get("Items", []))
            lek = resp.get("LastEvaluatedKey")
            if not lek:
                break
            kwargs["ExclusiveStartKey"] = lek
        meta = guests = None
        constraints: list[dict] = []
        for item in items:
            sk = item["SK"]
            if sk == "META":
                meta = item
            elif sk == "GUESTS":
                guests = item
            elif sk.startswith("CON#"):
                constraints.append(item)
        constraints.sort(key=lambda c: (c.get("createdAt", ""), c.get("constraintId", "")))
        return meta, guests, constraints

    def put_guests(self, event_id: str, item: dict, guest_count: int) -> None:
        _conditional(
            self.table.put_item, Item=item, ConditionExpression="attribute_not_exists(PK)"
        )
        self.table.update_item(
            Key={"PK": event_pk(event_id), "SK": "META"},
            UpdateExpression="SET guestCount = :n",
            ExpressionAttributeValues={":n": guest_count},
        )

    # Rewrite the guest list under an optimistic version
    def update_guests(
        self, event_id: str, fields: dict, expected_version: int, guest_count: int
    ) -> None:
        """SET the given GUESTS fields plus version = expected_version + 1, only if the stored
        version still equals expected_version (a GUESTS item without `version` counts as 0).
        Raises ConditionalCheckFailed on a concurrent change. Then sets META guestCount."""
        names = {"#ver": "version"}
        values: dict[str, object] = {":v": expected_version, ":next": expected_version + 1}
        sets = ["#ver = :next"]
        for i, (key, value) in enumerate(fields.items()):
            names[f"#f{i}"] = key
            values[f":f{i}"] = value
            sets.append(f"#f{i} = :f{i}")
        cond = "attribute_exists(PK) AND #ver = :v"
        if expected_version == 0:
            cond = "attribute_exists(PK) AND (attribute_not_exists(#ver) OR #ver = :v)"
        _conditional(
            self.table.update_item,
            Key={"PK": event_pk(event_id), "SK": "GUESTS"},
            UpdateExpression="SET " + ", ".join(sets),
            ConditionExpression=cond,
            ExpressionAttributeNames=names,
            ExpressionAttributeValues=values,
        )
        self.table.update_item(
            Key={"PK": event_pk(event_id), "SK": "META"},
            UpdateExpression="SET guestCount = :n",
            ExpressionAttributeValues={":n": guest_count},
        )

    # Replace the hall under a conditional write on META
    def update_tables(
        self,
        event_id: str,
        tables: list[dict],
        last_table_num: int,
        expected_tables: list[dict],
        expected_guest_count: int,
        expected_constraint_count: int,
    ) -> None:
        """SET tables and lastTableNum on META only if tables, guestCount and constraintCount
        still equal what the caller read. Raises ConditionalCheckFailed on a concurrent change."""
        _conditional(
            self.table.update_item,
            Key={"PK": event_pk(event_id), "SK": "META"},
            UpdateExpression="SET tables = :t, lastTableNum = :n",
            ConditionExpression=(
                "attribute_exists(PK) AND tables = :old AND guestCount = :gc "
                "AND constraintCount = :cc"
            ),
            ExpressionAttributeValues={
                ":t": tables,
                ":n": last_table_num,
                ":old": expected_tables,
                ":gc": expected_guest_count,
                ":cc": expected_constraint_count,
            },
        )

    def put_constraint(self, event_id: str, item: dict) -> None:
        _conditional(
            self.table.put_item, Item=item, ConditionExpression="attribute_not_exists(PK)"
        )
        self.table.update_item(
            Key={"PK": event_pk(event_id), "SK": "META"},
            UpdateExpression="ADD constraintCount :one",
            ExpressionAttributeValues={":one": 1},
        )

    def delete_constraint(self, event_id: str, constraint_id: str) -> bool:
        """Deletes one CON# item. Returns False when it does not exist."""
        try:
            _conditional(
                self.table.delete_item,
                Key={"PK": event_pk(event_id), "SK": "CON#" + constraint_id},
                ConditionExpression="attribute_exists(PK)",
            )
        except ConditionalCheckFailed:
            return False
        self.table.update_item(
            Key={"PK": event_pk(event_id), "SK": "META"},
            UpdateExpression="ADD constraintCount :minus",
            ExpressionAttributeValues={":minus": -1},
        )
        return True

    def delete_constraints(self, event_id: str, constraint_ids: list[str]) -> list[str]:
        return [c for c in constraint_ids if self.delete_constraint(event_id, c)]

    # Rewrite expiresAt on every item of the event
    def set_event_expiry(self, event_id: str, end_date: str, expires: int) -> int:
        """Query every key of the event, then UpdateItem each with the new expiresAt; META also
        gets endDate. Returns the item count."""
        kwargs = {
            "KeyConditionExpression": Key("PK").eq(event_pk(event_id)),
            "ProjectionExpression": "PK, SK",
        }
        keys: list[dict] = []
        while True:
            resp = self.table.query(**kwargs)
            keys.extend({"PK": i["PK"], "SK": i["SK"]} for i in resp.get("Items", []))
            lek = resp.get("LastEvaluatedKey")
            if not lek:
                break
            kwargs["ExclusiveStartKey"] = lek
        for key in sorted(keys, key=lambda k: k["SK"] != "META"):
            if key["SK"] == "META":
                self.table.update_item(
                    Key=key,
                    UpdateExpression="SET expiresAt = :e, endDate = :d",
                    ExpressionAttributeValues={":e": expires, ":d": end_date},
                )
            else:
                self.table.update_item(
                    Key=key,
                    UpdateExpression="SET expiresAt = :e",
                    ExpressionAttributeValues={":e": expires},
                )
        return len(keys)

    def delete_event(self, event_id: str) -> int:
        """Deletes every item with PK = EVENT#<eventId>, META last. Returns the item count."""
        kwargs = {
            "KeyConditionExpression": Key("PK").eq(event_pk(event_id)),
            "ProjectionExpression": "PK, SK",
        }
        keys: list[dict] = []
        while True:
            resp = self.table.query(**kwargs)
            keys.extend({"PK": i["PK"], "SK": i["SK"]} for i in resp.get("Items", []))
            lek = resp.get("LastEvaluatedKey")
            if not lek:
                break
            kwargs["ExclusiveStartKey"] = lek
        meta = [k for k in keys if k["SK"] == "META"]
        rest = [k for k in keys if k["SK"] != "META"]
        for i in range(0, len(rest), BATCH_SIZE):
            self._batch_delete(rest[i : i + BATCH_SIZE])
        if meta:
            self._batch_delete(meta)
        return len(keys)

    def _batch_delete(self, keys: list[dict]) -> None:
        client = self.table.meta.client
        name = self.table.name
        request = {name: [{"DeleteRequest": {"Key": k}} for k in keys]}
        for attempt in range(MAX_UNPROCESSED_RETRIES + 1):
            resp = client.batch_write_item(RequestItems=request)
            request = resp.get("UnprocessedItems") or {}
            if not request:
                return
            time.sleep(min(0.05 * (2**attempt), 1.0))
        raise RuntimeError("BatchWriteItem left unprocessed items after retries")

    def put_solve(self, event_id: str, item: dict) -> None:
        _conditional(
            self.table.put_item, Item=item, ConditionExpression="attribute_not_exists(PK)"
        )

    def update_solve(self, event_id: str, run_id: str, fields: dict) -> None:
        names: dict[str, str] = {}
        values: dict[str, object] = {}
        sets: list[str] = []
        for i, (key, value) in enumerate(fields.items()):
            names[f"#f{i}"] = key
            values[f":v{i}"] = value
            sets.append(f"#f{i} = :v{i}")
        _conditional(
            self.table.update_item,
            Key={"PK": event_pk(event_id), "SK": "SOLVE#" + run_id},
            UpdateExpression="SET " + ", ".join(sets),
            ExpressionAttributeNames=names,
            ExpressionAttributeValues=values,
            ConditionExpression="attribute_exists(PK)",
        )

    def get_solve(self, event_id: str, run_id: str) -> dict | None:
        resp = self.table.get_item(Key={"PK": event_pk(event_id), "SK": "SOLVE#" + run_id})
        return resp.get("Item")

    # Newest solve that is a real plan or run. Re-seat previews (PREVIEW, ACCEPTED) are skipped.
    def get_latest_solve(self, event_id: str) -> dict | None:
        kwargs = {
            "KeyConditionExpression": Key("PK").eq(event_pk(event_id))
            & Key("SK").begins_with("SOLVE#"),
            "ScanIndexForward": False,
        }
        while True:
            resp = self.table.query(**kwargs)
            for item in resp.get("Items", []):
                if item.get("status") not in PREVIEW_STATUSES:
                    return item
            lek = resp.get("LastEvaluatedKey")
            if not lek:
                return None
            kwargs["ExclusiveStartKey"] = lek

    # Newest RUNNING solve, small projection
    def get_running_solve(self, event_id: str) -> dict | None:
        kwargs = {
            "KeyConditionExpression": Key("PK").eq(event_pk(event_id))
            & Key("SK").begins_with("SOLVE#"),
            "ScanIndexForward": False,
            "ProjectionExpression": "runId, #s, keepSeatsFrom",
            "ExpressionAttributeNames": {"#s": "status"},
        }
        while True:
            resp = self.table.query(**kwargs)
            for item in resp.get("Items", []):
                if item.get("status") == "RUNNING":
                    return item
            lek = resp.get("LastEvaluatedKey")
            if not lek:
                return None
            kwargs["ExclusiveStartKey"] = lek

    # Newest DONE or RUNNING solve
    def get_latest_live_solve(self, event_id: str) -> dict | None:
        kwargs = {
            "KeyConditionExpression": Key("PK").eq(event_pk(event_id))
            & Key("SK").begins_with("SOLVE#"),
            "ScanIndexForward": False,
        }
        while True:
            resp = self.table.query(**kwargs)
            for item in resp.get("Items", []):
                if item.get("status") in ("DONE", "RUNNING"):
                    return item
            lek = resp.get("LastEvaluatedKey")
            if not lek:
                return None
            kwargs["ExclusiveStartKey"] = lek

    # Replace the read-only token hash on META
    def set_view_token_hash(self, event_id: str, token_hash: str) -> None:
        _conditional(
            self.table.update_item,
            Key={"PK": event_pk(event_id), "SK": "META"},
            UpdateExpression="SET viewTokenHash = :h",
            ConditionExpression="attribute_exists(PK)",
            ExpressionAttributeValues={":h": token_hash},
        )

    def load_problem(self, event_id: str) -> Problem | None:
        meta, guests_item, constraint_items = self.get_event_items(event_id)
        return problem_from_items(meta, guests_item, constraint_items)


def problem_from_items(meta, guests_item, constraint_items) -> Problem | None:
    if meta is None:
        return None
    guests = to_jsonable(guests_item["guests"]) if guests_item else []
    return problem_from_dicts(
        to_jsonable(meta["tables"]),
        guests,
        [constraint_item_to_dict(c) for c in constraint_items],
    )
