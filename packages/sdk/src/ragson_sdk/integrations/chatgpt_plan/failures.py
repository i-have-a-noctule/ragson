import random
from collections.abc import Iterable
from http import HTTPStatus

import httpx
from pydantic import ValidationError

from ragson_sdk.core.backoff import wait_seconds_before_retry
from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.core.redaction import redact_secrets
from ragson_sdk.core.retry_after import retry_after_seconds_from
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.integrations.chatgpt_plan.schemas import ErrorDetail, ErrorResponse
from ragson_sdk.language_models.errors import (
    LanguageModelAccountRefusedError,
    LanguageModelAuthenticationError,
    LanguageModelPlanLimitError,
    LanguageModelRateLimitError,
    LanguageModelRequestError,
)

PLAN_LIMIT_CODE = "subscription_sharing_usage_limit_exceeded"
INVALID_USER_CODE = "subscription_sharing_invalid_user"
UNSUPPORTED_CAPABILITY_CODE = "subscription_sharing_unsupported_capability"
RATE_LIMIT_CODES = frozenset({"rate_limit_exceeded"})
ACCESS_CODES = frozenset(
    {
        INVALID_USER_CODE,
        "subscription_sharing_user_not_eligible",
        "chatpass_v2_scope_not_authorized",
        "chatpass_v2_invalid_authorization_context",
    }
)
PLAN_LIMIT_MESSAGE = "Your ChatGPT subscription limit was reached."
MAXIMUM_ERROR_CHARACTERS = 500


class PlanFailure(FrozenModel):
    """Why OpenAI did not answer. A failure inside an open stream has no status code."""

    status_code: int | None = None
    code: str | None = None
    param: str | None = None
    message: str
    retry_after_seconds: float | None = None
    lost_connection: bool = False

    @property
    def is_plan_limit(self) -> bool:
        return self.code == PLAN_LIMIT_CODE

    @property
    def is_unauthorized(self) -> bool:
        return self.status_code == HTTPStatus.UNAUTHORIZED or self.code == INVALID_USER_CODE

    @property
    def is_rate_limited(self) -> bool:
        return self.status_code == HTTPStatus.TOO_MANY_REQUESTS or self.code in RATE_LIMIT_CODES

    @property
    def is_transient(self) -> bool:
        if self.is_plan_limit:
            return False
        is_server_error = (
            self.status_code is not None and self.status_code >= HTTPStatus.INTERNAL_SERVER_ERROR
        )
        return self.lost_connection or self.is_rate_limited or is_server_error

    def wait_seconds(self, attempt: int, jitter: random.Random) -> float:
        return wait_seconds_before_retry(
            requested_wait_seconds=self.retry_after_seconds,
            is_rate_limited=self.is_rate_limited,
            attempt=attempt,
            jitter=jitter,
        )

    def as_error(self, *, secrets: Iterable[str]) -> RagSdkError:
        if self.is_plan_limit:
            return LanguageModelPlanLimitError(PLAN_LIMIT_MESSAGE)
        detail = redact_secrets(self.message, secrets)[:MAXIMUM_ERROR_CHARACTERS]
        refusal = f"OpenAI refused the ChatGPT subscription of this connection: {detail}"
        if self.is_unauthorized or self.code in ACCESS_CODES:
            return LanguageModelAccountRefusedError(refusal)
        # Without a code, OpenAI can refuse one model and still answer with another one.
        if self.status_code == HTTPStatus.FORBIDDEN:
            return LanguageModelAuthenticationError(refusal)
        if self.is_rate_limited:
            return LanguageModelRateLimitError(f"ChatGPT subscription rate limit: {detail}")
        if self.code == UNSUPPORTED_CAPABILITY_CODE:
            return LanguageModelRequestError(
                "a ChatGPT subscription does not support "
                f"{self.param or 'a part of this request'}: {detail}"
            )
        return LanguageModelRequestError(f"ChatGPT subscription request failed: {detail}")


def failure_of(detail: ErrorDetail) -> PlanFailure:
    return PlanFailure(
        code=detail.code,
        param=detail.param,
        message=detail.message or detail.code or "OpenAI gave no reason",
    )


async def plan_failure(response: httpx.Response) -> PlanFailure:
    """Reads a refused request. Before a stream opens, the body can be plain text."""
    body = (await response.aread()).decode(errors="replace")
    try:
        detail = ErrorResponse.model_validate_json(body).error
    except ValidationError:
        detail = ErrorDetail(message=body or None)
    return failure_of(detail).model_copy(
        update={
            "status_code": response.status_code,
            "message": f"{response.status_code} {detail.message or detail.code or ''}".strip(),
            "retry_after_seconds": retry_after_seconds_from(response.headers),
        }
    )
