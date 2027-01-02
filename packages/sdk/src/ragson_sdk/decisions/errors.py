from ragson_sdk.core.errors import (
    ProviderAuthenticationError,
    ProviderPlanLimitError,
    ProviderRateLimitError,
    RagSdkError,
)


class DecisionError(RagSdkError):
    pass


class DecisionFailedError(DecisionError):
    pass


class DecisionRequestError(DecisionFailedError):
    pass


class DecisionRateLimitError(DecisionRequestError, ProviderRateLimitError):
    pass


class DecisionPlanLimitError(DecisionRateLimitError, ProviderPlanLimitError):
    pass


class DecisionAuthenticationError(DecisionError, ProviderAuthenticationError):
    pass


class DecisionIncompleteError(DecisionFailedError):
    def __init__(self, *, missing_question_ids: tuple[str, ...]) -> None:
        self.missing_question_ids = missing_question_ids
        super().__init__(f"decision model did not answer: {', '.join(missing_question_ids)}")


class DecisionInvalidAnswerError(DecisionFailedError):
    pass
