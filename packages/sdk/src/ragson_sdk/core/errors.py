class RagSdkError(Exception):
    pass


class ProviderAuthenticationError(RagSdkError):
    pass


class ProviderRateLimitError(RagSdkError):
    pass


class ProviderAccountPausedError(RagSdkError):
    """Every later call of this account fails the same way, so a job stops here."""


class ProviderPlanLimitError(ProviderAccountPausedError, ProviderRateLimitError):
    """`may_clear_soon` marks a limit that the provider words like a short rate limit."""

    def __init__(self, message: str, *, may_clear_soon: bool = False) -> None:
        self.may_clear_soon = may_clear_soon
        super().__init__(message)


class ProviderSignInExpiredError(ProviderAccountPausedError, ProviderAuthenticationError):
    pass


class ModelUnavailableError(RagSdkError):
    def __init__(self, *, model_name: str) -> None:
        self.model_name = model_name
        super().__init__(f"model {model_name} is not available locally; download it first")


class ScoreContractViolationError(RagSdkError):
    def __init__(self, *, component: str, chunk_id: str, score: float) -> None:
        self.component = component
        self.chunk_id = chunk_id
        self.score = score
        super().__init__(
            f"{component} produced score {score} for {chunk_id}; scores must be within [0, 1]"
        )


class ManagedClientOperationError(RagSdkError):
    def __init__(self, *, client: str, operation: str, cause: str) -> None:
        self.client = client
        self.operation = operation
        self.cause = cause
        super().__init__(f"{client} {operation} failed: {cause}")
