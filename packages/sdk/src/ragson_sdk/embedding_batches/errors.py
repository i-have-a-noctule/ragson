from ragson_sdk.core.errors import ProviderAuthenticationError, ProviderRateLimitError, RagSdkError


class EmbeddingBatchError(RagSdkError):
    pass


class EmbeddingBatchRejectedError(EmbeddingBatchError):
    pass


class EmbeddingBatchRateLimitError(EmbeddingBatchRejectedError, ProviderRateLimitError):
    pass


class EmbeddingBatchFailedError(EmbeddingBatchError):
    pass


class EmbeddingBatchUnavailableError(EmbeddingBatchError):
    pass


class EmbeddingBatchAuthenticationError(EmbeddingBatchError, ProviderAuthenticationError):
    pass


class EmbeddingBatchTooLargeError(EmbeddingBatchError):
    def __init__(self, *, items: int, maximum_items: int) -> None:
        self.items = items
        self.maximum_items = maximum_items
        super().__init__(
            f"embedding batch of {items} items exceeds the limit of {maximum_items} items"
        )
