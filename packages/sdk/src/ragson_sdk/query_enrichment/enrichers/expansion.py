from collections.abc import Sequence
from typing import ClassVar, override

from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.prompts.base import Prompt
from ragson_sdk.query_enrichment.base import LanguageModelEnricher
from ragson_sdk.query_enrichment.errors import EnrichmentOutputError
from ragson_sdk.query_enrichment.prompts import ExpandPrompt, ExpandRequest
from ragson_sdk.query_enrichment.schemas import (
    EnrichmentRequest,
    EnrichmentResult,
    EnrichmentTechnique,
    ExpansionSettings,
    ExpansionTerms,
)
from ragson_sdk.query_enrichment.search_queries import distinct_search_queries
from ragson_sdk.tracing.base import TracingRuntime


def expanded_queries(
    search_queries: Sequence[str], expansions: Sequence[ExpansionTerms], *, maximum_terms: int
) -> tuple[str, ...]:
    terms_by_query_number = {
        expansion.query_number: distinct_search_queries(expansion.terms)[:maximum_terms]
        for expansion in expansions
    }
    return tuple(
        " ".join((search_query, *terms_by_query_number.get(query_number, ())))
        for query_number, search_query in enumerate(search_queries, start=1)
    )


class ExpansionEnricher(LanguageModelEnricher):
    """Adds related terms to every search query, in one model call for all of them."""

    name: ClassVar[EnrichmentTechnique] = EnrichmentTechnique.EXPANSION
    prompt: ClassVar[Prompt] = ExpandPrompt()

    def __init__(
        self,
        *,
        language_model: LanguageModel,
        temperature: float | None = None,
        settings: ExpansionSettings,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(language_model=language_model, temperature=temperature, tracing=tracing)
        self._settings = settings

    @override
    async def _enrich(self, request: EnrichmentRequest) -> EnrichmentResult:
        search_queries = request.plan.search_queries
        completion = await self._language_model.complete(
            self.prompt.completion_request(
                ExpandRequest(queries=search_queries, maximum_terms=self._settings.maximum_terms),
                temperature=self._temperature,
            )
        )
        expansions = self._expansion_terms_of(completion)
        expanded = expanded_queries(
            search_queries, expansions, maximum_terms=self._settings.maximum_terms
        )
        if expanded == search_queries:
            raise EnrichmentOutputError(technique=self.name, reason="the model wrote no terms")
        return EnrichmentResult(
            plan=request.plan.model_copy(
                update={"search_queries": distinct_search_queries(expanded)}
            ),
            usage=completion.usage,
        )
