from abc import abstractmethod
from typing import ClassVar, final, override

from ragson_sdk.answering.prompts import AnswerPrompt
from ragson_sdk.answering.schemas import AnswerGeneratorName, AnswerRequest, GeneratedAnswer
from ragson_sdk.core.component import ModelBackedComponent
from ragson_sdk.core.latency import measure_latency
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.schemas import SpanRequest


class AnswerGenerator(ModelBackedComponent):
    family: ClassVar[str] = "answering"
    name: ClassVar[AnswerGeneratorName]

    def __init__(
        self,
        *,
        language_model: LanguageModel,
        temperature: float | None = None,
        approach_text: str = "",
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._language_model = language_model
        self._temperature = temperature
        self._approach_text = approach_text

    @property
    @override
    def model_name(self) -> str:
        return self._language_model.model_name

    @final
    async def generate(self, request: AnswerRequest) -> GeneratedAnswer:
        with (
            self._tracing.span(SpanRequest(name=self.span_name(self.name), input=request.question)),
            measure_latency("answer_generation"),
        ):
            return await self._generate(request)

    @abstractmethod
    def answer_prompt(self) -> AnswerPrompt:
        """The prompt of this answer style."""

    @abstractmethod
    def answer_text(self, completion_text: str) -> str:
        """The answer in what the model wrote."""

    @abstractmethod
    async def _generate(self, request: AnswerRequest) -> GeneratedAnswer: ...
