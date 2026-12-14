from typing import ClassVar, override

from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.prompts.base import Prompt
from ragson_sdk.query_enrichment.base import LanguageModelEnricher
from ragson_sdk.query_enrichment.prompts import RewritePrompt, RewriteRequest
from ragson_sdk.query_enrichment.schemas import (
    EnrichmentRequest,
    EnrichmentResult,
    EnrichmentTechnique,
    RewritingSettings,
)
from ragson_sdk.query_enrichment.search_queries import distinct_search_queries
from ragson_sdk.tracing.base import TracingRuntime


class RewritingEnricher(LanguageModelEnricher):
    """Rewrites the primary search query into the words a document would use."""

    name: ClassVar[EnrichmentTechnique] = EnrichmentTechnique.REWRITING
    prompt: ClassVar[Prompt] = RewritePrompt()

    def __init__(
        self,
        *,
        language_model: LanguageModel,
        temperature: float | None = None,
        settings: RewritingSettings,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(language_model=language_model, temperature=temperature, tracing=tracing)
        self._settings = settings

    @override
    async def _enrich(self, request: EnrichmentRequest) -> EnrichmentResult:
        primary_query, *other_queries = request.plan.search_queries
        completion = await self._language_model.complete(
            self.prompt.completion_request(
                RewriteRequest(query=primary_query), temperature=self._temperature
            )
        )
        rewritten_query = self._strings_of(completion)[0]
        kept_original = (primary_query,) if self._settings.keep_original_query else ()
        search_queries = distinct_search_queries((rewritten_query, *kept_original, *other_queries))
        return EnrichmentResult(
            plan=request.plan.model_copy(update={"search_queries": search_queries}),
            usage=completion.usage,
        )
