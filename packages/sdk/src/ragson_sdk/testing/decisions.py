from collections.abc import Mapping
from typing import ClassVar, override

from ragson_sdk.decisions.base import DecisionModel
from ragson_sdk.decisions.errors import DecisionFailedError
from ragson_sdk.decisions.schemas import DecisionModelName, DecisionRequest, DecisionResult
from ragson_sdk.tracing.base import TracingRuntime

FAKE_DECISION_MODEL_NAME = "fake-decision"
DEFAULT_FAKE_PROBABILITY = 0.5


class FakeDecisionModel(DecisionModel):
    name: ClassVar[DecisionModelName] = DecisionModelName.LITELLM

    def __init__(
        self,
        *,
        probabilities: Mapping[str, float] | None = None,
        failure: DecisionFailedError | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._probabilities = dict(probabilities or {})
        self._failure = failure
        self.requests: list[DecisionRequest] = []

    @property
    @override
    def model_name(self) -> str:
        return FAKE_DECISION_MODEL_NAME

    @override
    async def _decide(self, request: DecisionRequest) -> DecisionResult:
        self.requests.append(request)
        if self._failure is not None:
            raise self._failure
        return DecisionResult(
            probabilities={
                question.question_id: self._probabilities.get(
                    question.question_id, DEFAULT_FAKE_PROBABILITY
                )
                for question in request.questions
            }
        )
