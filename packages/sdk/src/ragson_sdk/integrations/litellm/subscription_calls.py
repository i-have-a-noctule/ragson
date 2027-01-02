import re
from collections.abc import Generator
from contextlib import contextmanager

from openai import OpenAIError, RateLimitError

from ragson_sdk.core.errors import ProviderPlanLimitError
from ragson_sdk.core.redaction import redact_secrets
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments, SubscriptionCallRules


def states_plan_limit(error: Exception, subscription: SubscriptionCallRules | None) -> bool:
    """True when a retry can not help. LiteLLM keeps the error type in the text or in the body."""
    if subscription is None:
        return False
    pattern = subscription.plan_limit_pattern_by_status.get(getattr(error, "status_code", 0))
    if pattern is None:
        return False
    error_text = f"{error} {getattr(error, 'body', None)}"
    return re.search(pattern, error_text, re.IGNORECASE) is not None


@contextmanager
def translated_plan_limits(
    call_arguments: LiteLLMCallArguments, *, error_type: type[ProviderPlanLimitError]
) -> Generator[None, None, None]:
    subscription = call_arguments.subscription
    try:
        yield
    except OpenAIError as error:
        if subscription is None:
            raise
        is_lasting_rate_limit = subscription.rate_limit_is_plan_limit and isinstance(
            error, RateLimitError
        )
        if not is_lasting_rate_limit and not states_plan_limit(error, subscription):
            raise
        raise error_type(
            f"your {subscription.name} can not run more calls for now: "
            f"{redact_secrets(str(error), call_arguments.secret_values)}"
        ) from None
