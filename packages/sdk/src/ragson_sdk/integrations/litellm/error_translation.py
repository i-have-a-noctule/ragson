from collections.abc import Generator
from contextlib import contextmanager

from openai import AuthenticationError, OpenAIError, RateLimitError

from ragson_sdk.core.errors import ProviderAuthenticationError, RagSdkError
from ragson_sdk.core.redaction import redact_secrets
from ragson_sdk.integrations.litellm.runtime import LITELLM_MODULE_NAME, get_litellm


def _raised_by_litellm(error: Exception) -> bool:
    return type(error).__module__.startswith(LITELLM_MODULE_NAME)


@contextmanager
def translated_litellm_errors(
    *,
    operation: str,
    secret_values: tuple[str, ...],
    request_error_type: type[RagSdkError],
    rate_limit_error_type: type[RagSdkError],
    authentication_error_type: type[ProviderAuthenticationError],
) -> Generator[None, None, None]:
    litellm = get_litellm()
    try:
        yield
    # litellm raises subclasses of the openai errors; its file and batch calls raise openai's own.
    except AuthenticationError as error:
        raise authentication_error_type(
            f"{operation} authentication failed: {redact_secrets(str(error), secret_values)}"
        ) from None
    except RateLimitError as error:
        raise rate_limit_error_type(
            f"{operation} hit the provider rate limit: {redact_secrets(str(error), secret_values)}"
        ) from None
    except (
        Exception
    ) as error:  # litellm raises provider errors from many modules without a common base
        is_provider_error = isinstance(
            error, OpenAIError | litellm.BudgetExceededError
        ) or _raised_by_litellm(error)
        if not is_provider_error:
            raise
        raise request_error_type(
            f"{operation} failed: {redact_secrets(str(error), secret_values)}"
        ) from None
