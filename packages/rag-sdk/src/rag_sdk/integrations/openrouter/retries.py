import random
from http import HTTPStatus

import httpx

from rag_sdk.core.backoff import wait_seconds_before_retry
from rag_sdk.core.retry_after import retry_after_seconds_from


def is_transient(status_code: int) -> bool:
    return (
        status_code == HTTPStatus.TOO_MANY_REQUESTS
        or status_code >= HTTPStatus.INTERNAL_SERVER_ERROR
    )


def response_wait_seconds(response: httpx.Response, attempt: int, jitter: random.Random) -> float:
    return wait_seconds_before_retry(
        requested_wait_seconds=retry_after_seconds_from(response.headers),
        is_rate_limited=response.status_code == HTTPStatus.TOO_MANY_REQUESTS,
        attempt=attempt,
        jitter=jitter,
    )
