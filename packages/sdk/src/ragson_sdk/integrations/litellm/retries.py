import random
import threading
import time
from collections.abc import Callable
from typing import TypeVar

from openai import APIStatusError

from ragson_sdk.core.backoff import wait_seconds_before_retry
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.retry_after import retry_after_seconds_from
from ragson_sdk.integrations.litellm.runtime import get_litellm

ResultT = TypeVar("ResultT")


def _retryable_errors() -> tuple[type[Exception], ...]:
    litellm = get_litellm()
    return (
        litellm.RateLimitError,
        litellm.InternalServerError,
        litellm.ServiceUnavailableError,
        litellm.Timeout,
        litellm.APIConnectionError,
    )


def _retry_after_seconds(error: Exception) -> float | None:
    if not isinstance(error, APIStatusError):
        return None
    return retry_after_seconds_from(error.response.headers)


def call_with_retries[ResultT](
    operation: Callable[[], ResultT], *, call_attempts: CallAttempts, random_seed: int
) -> ResultT:
    retryable_errors = _retryable_errors()
    rate_limit_error = get_litellm().RateLimitError
    # Parallel runs share one seed; the thread id keeps their rate-limit retries from lining up.
    jitter = random.Random(random_seed + threading.get_ident())
    for attempt in range(1, call_attempts.current()):
        try:
            return operation()
        except retryable_errors as error:
            time.sleep(
                wait_seconds_before_retry(
                    requested_wait_seconds=_retry_after_seconds(error),
                    is_rate_limited=isinstance(error, rate_limit_error),
                    attempt=attempt,
                    jitter=jitter,
                )
            )
    return operation()
