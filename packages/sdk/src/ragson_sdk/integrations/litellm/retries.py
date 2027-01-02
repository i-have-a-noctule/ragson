import asyncio
import random
from collections.abc import Awaitable, Callable
from typing import TypeVar

from openai import APIConnectionError, APIStatusError, InternalServerError, RateLimitError

from ragson_sdk.core.backoff import wait_seconds_before_retry
from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.retry_after import retry_after_seconds_from
from ragson_sdk.integrations.litellm.runtime import get_litellm
from ragson_sdk.integrations.litellm.schemas import SubscriptionCallRules
from ragson_sdk.integrations.litellm.subscription_calls import states_plan_limit

ResultT = TypeVar("ResultT")
LITELLM_HEADERS_ATTRIBUTE = "litellm_response_headers"


def _retryable_errors() -> tuple[type[Exception], ...]:
    # litellm raises subclasses of the openai errors, except for this one.
    return (
        RateLimitError,
        InternalServerError,
        APIConnectionError,
        get_litellm().ServiceUnavailableError,
    )


def _retry_after_seconds(error: Exception) -> float | None:
    if not isinstance(error, APIStatusError):
        return None
    # litellm rebuilds the response without its headers and keeps them on the error.
    headers = getattr(error, LITELLM_HEADERS_ATTRIBUTE, None) or error.response.headers
    return retry_after_seconds_from(headers)


async def call_with_retries[ResultT](
    operation: Callable[[], Awaitable[ResultT]],
    *,
    call_attempts: CallAttempts,
    random_seed: int,
    subscription: SubscriptionCallRules | None = None,
) -> ResultT:
    retryable_errors = _retryable_errors()
    # Parallel runs share one seed; the task id keeps their rate-limit retries from lining up.
    jitter = random.Random(random_seed + id(asyncio.current_task()))
    for attempt in range(1, call_attempts.current()):
        try:
            return await operation()
        except retryable_errors as error:
            if states_plan_limit(error, subscription):
                raise
            await asyncio.sleep(
                wait_seconds_before_retry(
                    requested_wait_seconds=_retry_after_seconds(error),
                    is_rate_limited=isinstance(error, RateLimitError),
                    attempt=attempt,
                    jitter=jitter,
                )
            )
    return await operation()
