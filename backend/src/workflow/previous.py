"""keepSeatsFrom lookup for the solve workflow (R2 F3).

start_solve stores `keepSeatsFrom` on the new SOLVE item. The Map ItemSelector passes each worker
its runId, so it reads its own run. Only when runId is missing (old executions) does it fall back
to the event's newest RUNNING SOLVE item.
"""

from api.views import tables_assignment


def previous_plan(repo, event_id: str, run_id: str | None = None) -> tuple[str | None, dict | None]:
    """(keepSeatsFrom run id, guest id -> table id of that run's plan), or (None, None)."""
    run = repo.get_solve(event_id, run_id) if run_id else repo.get_running_solve(event_id)
    keep = (run or {}).get("keepSeatsFrom")
    if not keep:
        return None, None
    prev = repo.get_solve(event_id, keep)
    result = (prev or {}).get("result") or {}
    assignment = result.get("assignment")
    if not assignment:
        raise RuntimeError(f"keepSeatsFrom run {keep} has no plan")
    return keep, {gid: tid for tid, gids in tables_assignment(assignment).items() for gid in gids}
