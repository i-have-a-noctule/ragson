from rag_sdk.core.errors import ProviderAuthenticationError, RagSdkError
from rag_sdk.core.schemas import ModelUsage


class RerankingError(RagSdkError):
    pass


class RerankingFailedError(RerankingError):
    pass


class RerankingAuthenticationError(RerankingError, ProviderAuthenticationError):
    pass


class RerankResponseParseError(RerankingFailedError):
    def __init__(self, message: str, *, usage: ModelUsage) -> None:
        self.usage = usage
        super().__init__(message)
