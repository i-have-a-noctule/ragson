import random
import threading
import time
from collections.abc import Callable
from typing import TypeVar

from openai import APIStatusError

from rag_sdk.core.retry_after import retry_after_seconds_from
from rag_sdk.integrations.litellm.runtime import get_litellm

ResultT = TypeVar("ResultT")

MAXIMUM_BACKOFF_SECONDS = 8
MAXIMUM_JITTER_SECONDS = 0.25


def _retryable_errors() -> tuple[type[Exception], ...]:
    litellm = get_litellm()
    return (
        litellm.RateLimitError,
        litellm.InternalServerError,
        litellm.ServiceUnavailableError,
        litellm.Timeout,
        litellm.APIConnectionError,
    )


def backoff_seconds(attempt: int, jitter: random.Random) -> float:
    exponential_backoff = min(2 ** (attempt - 1), MAXIMUM_BACKOFF_SECONDS)
    return exponential_backoff + jitter.uniform(0, MAXIMUM_JITTER_SECONDS)


def _retry_after_seconds(error: Exception) -> float | None:
    if not isinstance(error, APIStatusError):
        return None
    return retry_after_seconds_from(error.response.headers)


def call_with_retries[ResultT](
    operation: Callable[[], ResultT], *, max_attempts: int, random_seed: int
) -> ResultT:
    retryable_errors = _retryable_errors()
    # Parallel runs share one seed; the thread id keeps their rate-limit retries from lining up.
    jitter = random.Random(random_seed + threading.get_ident())
    for attempt in range(1, max_attempts):
        try:
            return operation()
        except retryable_errors as error:
            requested_wait_seconds = _retry_after_seconds(error)
            time.sleep(
                requested_wait_seconds
                if requested_wait_seconds is not None
                else backoff_seconds(attempt, jitter)
            )
    return operation()
