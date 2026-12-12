from ragson_sdk.core.errors import ProviderAuthenticationError, ProviderRateLimitError, RagSdkError


class LanguageModelError(RagSdkError):
    pass


class LanguageModelRequestError(LanguageModelError):
    pass


class LanguageModelRateLimitError(LanguageModelRequestError, ProviderRateLimitError):
    pass


class LanguageModelAuthenticationError(LanguageModelError, ProviderAuthenticationError):
    pass


class MalformedToolArgumentsError(LanguageModelRequestError):
    def __init__(self, *, tool_name: str) -> None:
        self.tool_name = tool_name
        super().__init__(f"model returned malformed tool arguments for {tool_name}")


class JsonOutputParseError(LanguageModelError):
    pass
