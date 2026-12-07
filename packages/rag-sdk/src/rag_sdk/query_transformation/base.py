from abc import abstractmethod
from typing import ClassVar, final, override

from rag_sdk.core.component import ModelBackedComponent
from rag_sdk.core.latency import measure_latency
from rag_sdk.language_models.base import LanguageModel
from rag_sdk.query_transformation.schemas import (
    QueryTransformerName,
    QueryVariants,
    TransformRequest,
)
from rag_sdk.tracing.base import TracingRuntime
from rag_sdk.tracing.schemas import SpanRequest


class QueryTransformer(ModelBackedComponent):
    """Writes the queries a retriever searches with, in place of or next to the question."""

    family: ClassVar[str] = "query_transformation"
    name: ClassVar[QueryTransformerName]

    def __init__(
        self, *, language_model: LanguageModel, tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        self._language_model = language_model

    @property
    @override
    def model_name(self) -> str:
        return self._language_model.model_name

    @final
    def transform(self, request: TransformRequest) -> QueryVariants:
        with (
            self._tracing.span(SpanRequest(name=self.span_name(self.name), input=request.query)),
            measure_latency("query_rewriting"),
        ):
            return self._transform(request)

    @abstractmethod
    def _transform(self, request: TransformRequest) -> QueryVariants: ...
