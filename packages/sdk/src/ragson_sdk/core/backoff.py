import random
from collections.abc import Mapping
from http import HTTPStatus

from ragson_sdk.core.retry_after import retry_after_seconds_from

MAXIMUM_BACKOFF_SECONDS = 8
MAXIMUM_RATE_LIMIT_BACKOFF_SECONDS = 30
MAXIMUM_JITTER_SECONDS = 0.25


def backoff_seconds(attempt: int, jitter: random.Random) -> float:
    exponential_backoff = min(2 ** (attempt - 1), MAXIMUM_BACKOFF_SECONDS)
    return exponential_backoff + jitter.uniform(0, MAXIMUM_JITTER_SECONDS)


def rate_limit_backoff_seconds(attempt: int, jitter: random.Random) -> float:
    exponential_backoff = min(2**attempt, MAXIMUM_RATE_LIMIT_BACKOFF_SECONDS)
    return exponential_backoff + jitter.uniform(0, MAXIMUM_JITTER_SECONDS)


def wait_seconds_before_retry(
    *,
    requested_wait_seconds: float | None,
    is_rate_limited: bool,
    attempt: int,
    jitter: random.Random,
) -> float:
    if requested_wait_seconds is not None:
        return requested_wait_seconds
    if is_rate_limited:
        return rate_limit_backoff_seconds(attempt, jitter)
    return backoff_seconds(attempt, jitter)


def response_wait_seconds(
    *, status_code: int, headers: Mapping[str, str], attempt: int, jitter: random.Random
) -> float:
    """The wait before retrying a failed HTTP response: its Retry-After, else the backoff."""
    return wait_seconds_before_retry(
        requested_wait_seconds=retry_after_seconds_from(headers),
        is_rate_limited=status_code == HTTPStatus.TOO_MANY_REQUESTS,
        attempt=attempt,
        jitter=jitter,
    )
