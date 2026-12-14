from abc import abstractmethod
from typing import ClassVar, final, override

from pydantic import ValidationError

from ragson_sdk.core.component import ModelBackedComponent
from ragson_sdk.core.latency import measure_latency
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.errors import JsonOutputParseError
from ragson_sdk.language_models.json_output import parse_json_array, parse_json_string_array
from ragson_sdk.language_models.schemas import CompletionResult
from ragson_sdk.query_enrichment.errors import EnrichmentOutputError
from ragson_sdk.query_enrichment.schemas import (
    EnrichmentRequest,
    EnrichmentResult,
    EnrichmentTechnique,
    ExpansionTerms,
)
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.schemas import SpanRequest


class QueryEnricher(ModelBackedComponent):
    """Turns one query plan into the next: what to search, and in which folders."""

    family: ClassVar[str] = "query_enrichment"
    name: ClassVar[EnrichmentTechnique]

    @final
    async def enrich(self, request: EnrichmentRequest) -> EnrichmentResult:
        span = SpanRequest(name=self.span_name(self.name), input=request.plan.question)
        with self._tracing.span(span), measure_latency("query_enrichment"):
            result = await self._enrich(request)
        if result.plan.question != request.plan.question:
            raise EnrichmentOutputError(
                technique=self.name, reason="an enricher never changes the original question"
            )
        return result

    @abstractmethod
    async def _enrich(self, request: EnrichmentRequest) -> EnrichmentResult: ...


class LanguageModelEnricher(QueryEnricher):
    def __init__(
        self,
        *,
        language_model: LanguageModel,
        temperature: float | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._language_model = language_model
        self._temperature = temperature

    @property
    @override
    def model_name(self) -> str:
        return self._language_model.model_name

    def _strings_of(self, completion: CompletionResult) -> list[str]:
        try:
            return parse_json_string_array(completion.content)
        except JsonOutputParseError as error:
            raise EnrichmentOutputError(technique=self.name, reason=str(error)) from error

    def _expansion_terms_of(self, completion: CompletionResult) -> list[ExpansionTerms]:
        try:
            return [
                ExpansionTerms.model_validate(entry)
                for entry in parse_json_array(completion.content)
            ]
        except (JsonOutputParseError, ValidationError) as error:
            raise EnrichmentOutputError(technique=self.name, reason=str(error)) from error
