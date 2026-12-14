from typing import ClassVar, override

from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.prompts.base import Prompt
from ragson_sdk.query_enrichment.base import LanguageModelEnricher
from ragson_sdk.query_enrichment.prompts import DecomposePrompt, DecomposeRequest
from ragson_sdk.query_enrichment.schemas import (
    DecompositionSettings,
    EnrichmentRequest,
    EnrichmentResult,
    EnrichmentTechnique,
)
from ragson_sdk.query_enrichment.search_queries import distinct_search_queries
from ragson_sdk.tracing.base import TracingRuntime


class DecompositionEnricher(LanguageModelEnricher):
    """Splits the primary search query into sub-questions, each one searched on its own."""

    name: ClassVar[EnrichmentTechnique] = EnrichmentTechnique.DECOMPOSITION
    prompt: ClassVar[Prompt] = DecomposePrompt()

    def __init__(
        self,
        *,
        language_model: LanguageModel,
        temperature: float | None = None,
        settings: DecompositionSettings,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(language_model=language_model, temperature=temperature, tracing=tracing)
        self._settings = settings

    @override
    async def _enrich(self, request: EnrichmentRequest) -> EnrichmentResult:
        primary_query, *other_queries = request.plan.search_queries
        maximum_sub_questions = self._settings.maximum_sub_questions
        completion = await self._language_model.complete(
            self.prompt.completion_request(
                DecomposeRequest(query=primary_query, maximum_sub_questions=maximum_sub_questions),
                temperature=self._temperature,
            )
        )
        sub_questions = self._strings_of(completion)[:maximum_sub_questions]
        search_queries = distinct_search_queries((*sub_questions, *other_queries))
        return EnrichmentResult(
            plan=request.plan.model_copy(update={"search_queries": search_queries}),
            usage=completion.usage,
        )
