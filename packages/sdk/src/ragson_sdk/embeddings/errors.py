from ragson_sdk.core.errors import ProviderAuthenticationError, ProviderRateLimitError, RagSdkError


class EmbeddingError(RagSdkError):
    pass


class EmbeddingFailedError(EmbeddingError):
    pass


class EmbeddingRequestError(EmbeddingFailedError):
    pass


class EmbeddingRateLimitError(EmbeddingRequestError, ProviderRateLimitError):
    pass


class EmbeddingAuthenticationError(EmbeddingError, ProviderAuthenticationError):
    pass


class EmbeddingCountMismatchError(EmbeddingFailedError):
    def __init__(self, *, expected: int, received: int) -> None:
        self.expected = expected
        self.received = received
        super().__init__(f"embedding model returned {received} vectors for {expected} inputs")


class EmbeddingDimensionsMismatchError(EmbeddingFailedError):
    def __init__(self, *, dimensions: tuple[int, ...]) -> None:
        self.dimensions = dimensions
        super().__init__(f"embedding model returned vectors of mixed dimensions: {dimensions}")


class EmbeddingModelLoadError(EmbeddingError):
    def __init__(self, *, model_name: str, cause: str) -> None:
        self.model_name = model_name
        super().__init__(f"failed to load embedding model {model_name}: {cause}")
