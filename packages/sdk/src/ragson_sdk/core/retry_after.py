import math
from collections.abc import Mapping

MAXIMUM_RETRY_AFTER_SECONDS = 30.0
RETRY_AFTER_HEADER = "retry-after"


def retry_after_seconds_from(headers: Mapping[str, str]) -> float | None:
    """Reads Retry-After as seconds; an HTTP date or a bad value falls back to the backoff."""
    header_value = next(
        (value for name, value in headers.items() if name.lower() == RETRY_AFTER_HEADER), None
    )
    if header_value is None:
        return None
    try:
        requested_seconds = float(header_value)
    except ValueError:
        return None
    if not math.isfinite(requested_seconds):
        return None
    return min(max(requested_seconds, 0.0), MAXIMUM_RETRY_AFTER_SECONDS)
