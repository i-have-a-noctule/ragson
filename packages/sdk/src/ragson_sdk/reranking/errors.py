from ragson_sdk.core.errors import ProviderAuthenticationError, ProviderRateLimitError, RagSdkError
from ragson_sdk.core.schemas import ModelUsage


class RerankingError(RagSdkError):
    pass


class RerankingFailedError(RerankingError):
    pass


class RerankingRateLimitError(RerankingFailedError, ProviderRateLimitError):
    pass


class RerankingAuthenticationError(RerankingError, ProviderAuthenticationError):
    pass


class RerankResponseParseError(RerankingFailedError):
    def __init__(self, message: str, *, usage: ModelUsage) -> None:
        self.usage = usage
        super().__init__(message)
