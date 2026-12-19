"""keepSeatsFrom lookup for the solve workflow (R2 F3).

start_solve stores `keepSeatsFrom` on the new SOLVE item. The Map state passes workers only
eventId, seed and iterations (ARCHITECTURE.md §7.1), so a worker reads the event's newest
RUNNING SOLVE item, which is the run it belongs to unless a second solve of the same event is
running at the same time (the UI allows one at a time).
"""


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
    return keep, {gid: tid for tid, gids in assignment.items() for gid in gids}
