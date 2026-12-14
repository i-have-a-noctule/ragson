from abc import abstractmethod
from typing import ClassVar, final

from ragson_sdk.core.component import ModelBackedComponent
from ragson_sdk.decisions.errors import DecisionIncompleteError
from ragson_sdk.decisions.schemas import DecisionModelName, DecisionRequest, DecisionResult
from ragson_sdk.tracing.payloads import observation_usage
from ragson_sdk.tracing.schemas import GenerationRequest, ObservationUpdate


class DecisionModel(ModelBackedComponent):
    family: ClassVar[str] = "decision"
    name: ClassVar[DecisionModelName]

    @final
    async def decide(self, request: DecisionRequest) -> DecisionResult:
        generation = GenerationRequest(
            name=self.span_name("decide"),
            model=self.model_name,
            input=request.model_dump(mode="json"),
            metadata={"component": self.name},
        )
        with self._tracing.generation(generation) as observation:
            result = await self._decide(request)
            asked_question_ids = {question.question_id for question in request.questions}
            missing_question_ids = asked_question_ids - result.probabilities.keys()
            if missing_question_ids:
                raise DecisionIncompleteError(
                    missing_question_ids=tuple(sorted(missing_question_ids))
                )
            observation.update(
                ObservationUpdate(
                    output=dict(result.probabilities), usage=observation_usage(result.usage)
                )
            )
            return result

    @abstractmethod
    async def _decide(self, request: DecisionRequest) -> DecisionResult: ...
