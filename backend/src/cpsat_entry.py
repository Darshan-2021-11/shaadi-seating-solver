"""Handler of the cpsat Lambda (the only function that ships OR-Tools).

One function, two modes, chosen by the event: an HTTP API event is the re-seat preview route; a
Step Functions payload `{"eventId", "runId"}` is the CP-SAT fallback of a full solve.
"""


def handler(event, context):
    if isinstance(event, dict) and "requestContext" in event:
        from api.reseat_preview import handler as preview

        return preview(event, context)
    from workflow.cpsat_fallback import handler as fallback

    return fallback(event, context)
