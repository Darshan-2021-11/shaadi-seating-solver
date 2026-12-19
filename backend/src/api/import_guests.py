"""POST /events/{eventId}/guests (stub; replaced by a T04 task)."""

from api.http import ApiError, handle_errors


@handle_errors("POST /events/{eventId}/guests")
def handler(event, context):
    raise ApiError(501, "NOT_IMPLEMENTED", "Not built yet")
