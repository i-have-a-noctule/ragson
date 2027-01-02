import re
from collections.abc import Generator
from contextlib import contextmanager
from hashlib import sha256

from openai import OpenAIError, RateLimitError

from ragson_sdk.core.errors import ProviderPlanLimitError
from ragson_sdk.core.redaction import redact_secrets
from ragson_sdk.integrations.litellm.schemas import LiteLLMCallArguments, SubscriptionCallRules
from ragson_sdk.language_models.schemas import ChatMessage, ToolChoice

CONVERSATION_ID_LENGTH = 32
# "litellm.RateLimitError: RateLimitError: OpenAIException - " says nothing to a user.
LITELLM_ERROR_PREFIX = re.compile(r"^(?:(?:litellm\.)?\w+Error: )*(?:\w+Exception - )?")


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
        is_stated_limit = states_plan_limit(error, subscription)
        if not is_lasting_rate_limit and not is_stated_limit:
            raise
        provider_message = LITELLM_ERROR_PREFIX.sub("", str(error))
        raise error_type(
            f"your {subscription.name} can not run more calls for now: "
            f"{redact_secrets(provider_message, call_arguments.secret_values)}",
            may_clear_soon=not is_stated_limit,
        ) from None


def conversation_id(messages: tuple[ChatMessage, ...]) -> str:
    """The same id for each turn of one conversation, because a turn only adds messages."""
    opening_length = next(
        (position for position, message in enumerate(messages, 1) if message.role == "user"),
        len(messages),
    )
    opening_text = "\n".join(message.content or "" for message in messages[:opening_length])
    return sha256(opening_text.encode()).hexdigest()[:CONVERSATION_ID_LENGTH]


def supported_tool_choice(
    tool_choice: ToolChoice, subscription: SubscriptionCallRules | None
) -> ToolChoice:
    """A model that can not be forced gets "auto", and the agent asks again after a text reply."""
    choices = subscription.tool_choices if subscription else None
    return tool_choice if choices is None or tool_choice in choices else "auto"
