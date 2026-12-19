"""GET /events/{eventId}/solves/{runId} (stub; replaced by a T04 task)."""

from api.http import ApiError, handle_errors


@handle_errors("GET /events/{eventId}/solves/{runId}")
def handler(event, context):
    raise ApiError(501, "NOT_IMPLEMENTED", "Not built yet")
