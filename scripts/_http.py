"""Shared urllib helper for the live check and smoke scripts (T32).

Retries only connection and handshake errors that happen before any HTTP response.
HTTP error statuses are returned to the caller, never retried.
"""

import socket
import ssl
import time
import urllib.error
import urllib.request

CONNECT_ATTEMPTS = 4


def _is_connect_error(exc: BaseException) -> bool:
    """True for errors that happen before any HTTP response: TLS handshake or connect
    timeouts, resets. Never true for an HTTP status."""
    if isinstance(exc, urllib.error.HTTPError):
        return False
    if isinstance(exc, urllib.error.URLError):
        return _is_connect_error(exc.reason) if isinstance(exc.reason, BaseException) else True
    return isinstance(exc, (ssl.SSLError, socket.timeout, TimeoutError, ConnectionResetError))


def urlopen_retry(req):
    """urlopen with up to 4 tries (backoff 1, 2, 4 s) on connection or handshake errors only.
    The request never reached the API, so a retry cannot apply a write twice. Returns
    (status, body bytes, headers); HTTP error statuses are returned, not retried."""
    for attempt in range(CONNECT_ATTEMPTS):
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                return resp.status, resp.read(), resp.headers
        except urllib.error.HTTPError as exc:
            return exc.code, exc.read(), exc.headers
        except (urllib.error.URLError, ssl.SSLError, OSError) as exc:
            if not _is_connect_error(exc) or attempt == CONNECT_ATTEMPTS - 1:
                raise
            time.sleep(2**attempt)
    raise AssertionError("unreachable")
