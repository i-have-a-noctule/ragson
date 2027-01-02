from ragson_sdk.core.errors import (
    ProviderAccountPausedError,
    ProviderAuthenticationError,
    ProviderPlanLimitError,
    ProviderRateLimitError,
    ProviderSignInExpiredError,
    RagSdkError,
)


class LanguageModelError(RagSdkError):
    pass


class LanguageModelRequestError(LanguageModelError):
    pass


class LanguageModelRateLimitError(LanguageModelRequestError, ProviderRateLimitError):
    pass


class LanguageModelAuthenticationError(LanguageModelError, ProviderAuthenticationError):
    pass


class LanguageModelPlanLimitError(LanguageModelRateLimitError, ProviderPlanLimitError):
    pass


class LanguageModelSignInExpiredError(LanguageModelAuthenticationError, ProviderSignInExpiredError):
    pass


class LanguageModelAccountRefusedError(
    LanguageModelAuthenticationError, ProviderAccountPausedError
):
    """The provider refuses the whole account, not one model or one request."""


class LanguageModelSignInUnavailableError(LanguageModelRequestError, ProviderAccountPausedError):
    """The sign-in could not be renewed for now, so no call of this account can start."""


class MalformedToolArgumentsError(LanguageModelRequestError):
    def __init__(self, *, tool_name: str) -> None:
        self.tool_name = tool_name
        super().__init__(f"model returned malformed tool arguments for {tool_name}")


class JsonOutputParseError(LanguageModelError):
    pass
