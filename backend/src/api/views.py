"""JSON views with the exact keys of ARCHITECTURE.md §6."""

import os

from api.http import to_jsonable


def region() -> str:
    return os.environ.get("AWS_REGION", "ap-south-1")


def constraint_view(item) -> dict:
    return {
        "id": item["constraintId"],
        "kind": item["kind"],
        "guestIds": list(item["guestIds"]),
        "tableId": item.get("tableId"),
        "createdAt": item["createdAt"],
    }


def solve_view(item: dict, region: str) -> dict:
    arn = item.get("executionArn")
    # Express execution ARNs contain ":express:"; the console uses another details route.
    route = "express-executions" if arn and ":express:" in arn else "v2/executions"
    console = (
        f"https://{region}.console.aws.amazon.com/states/home?region={region}"
        f"#/{route}/details/{arn}"
        if arn
        else None
    )
    return to_jsonable(
        {
            "runId": item["runId"],
            "status": item["status"],
            "startedAt": item["startedAt"],
            "finishedAt": item.get("finishedAt"),
            "executionArn": arn,
            "consoleUrl": console,
            "result": item.get("result"),
            "error": item.get("error"),
        }
    )


def event_view(meta, guests_item, constraint_items, latest_solve, region) -> dict:
    return to_jsonable(
        {
            "eventId": meta["eventId"],
            "name": meta["name"],
            "createdAt": meta["createdAt"],
            "endDate": meta.get("endDate"),
            "expiresAt": meta.get("expiresAt"),
            "tables": meta["tables"],
            "guests": guests_item["guests"] if guests_item else [],
            "guestSummary": guests_item["summary"] if guests_item else None,
            "constraints": [constraint_view(c) for c in constraint_items],
            "latestSolve": solve_view(latest_solve, region) if latest_solve else None,
        }
    )
