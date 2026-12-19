"""GET /events/{eventId}/solves/latest (R2 F4): newest DONE or RUNNING run."""

from api.deps import get_repo
from api.http import ApiError, handle_errors, json_response, path_param, require_read_access
from api.views import region, solve_view


@handle_errors("GET /events/{eventId}/solves/latest")
def handler(event, context):
    event_id = path_param(event, "eventId")
    repo = get_repo()
    meta = repo.get_event_meta(event_id)
    if meta is None:
        raise ApiError(404, "NOT_FOUND", "Event not found")
    require_read_access(event, meta)
    item = repo.get_latest_live_solve(event_id)
    if item is None:
        raise ApiError(404, "NOT_FOUND", "No solve run yet")
    return json_response(200, {"solve": solve_view(item, region())})
