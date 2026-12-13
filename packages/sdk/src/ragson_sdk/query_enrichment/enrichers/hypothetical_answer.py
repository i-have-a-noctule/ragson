from typing import ClassVar, override

from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.prompts.base import Prompt
from ragson_sdk.query_enrichment.base import LanguageModelEnricher
from ragson_sdk.query_enrichment.prompts import (
    HypotheticalAnswersPrompt,
    HypotheticalAnswersRequest,
)
from ragson_sdk.query_enrichment.schemas import (
    EnrichmentRequest,
    EnrichmentResult,
    EnrichmentTechnique,
    HypotheticalAnswerSettings,
)
from ragson_sdk.query_enrichment.search_queries import distinct_search_queries
from ragson_sdk.tracing.base import TracingRuntime


class HypotheticalAnswerEnricher(LanguageModelEnricher):
    """HyDE: searches with a short answer the model writes, since it reads like the documents."""

    name: ClassVar[EnrichmentTechnique] = EnrichmentTechnique.HYPOTHETICAL_ANSWER
    prompt: ClassVar[Prompt] = HypotheticalAnswersPrompt()

    def __init__(
        self,
        *,
        language_model: LanguageModel,
        temperature: float | None = None,
        settings: HypotheticalAnswerSettings,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(language_model=language_model, temperature=temperature, tracing=tracing)
        self._settings = settings

    @override
    async def _enrich(self, request: EnrichmentRequest) -> EnrichmentResult:
        search_queries = request.plan.search_queries
        completion = await self._language_model.complete(
            self.prompt.completion_request(
                HypotheticalAnswersRequest(queries=search_queries), temperature=self._temperature
            )
        )
        hypothetical_answers = self._strings_of(completion)[: len(search_queries)]
        unanswered_queries = search_queries[len(hypothetical_answers) :]
        kept_queries = search_queries if self._settings.keep_original_query else unanswered_queries
        return EnrichmentResult(
            plan=request.plan.model_copy(
                update={
                    "search_queries": distinct_search_queries(
                        (*hypothetical_answers, *kept_queries)
                    )
                }
            ),
            usage=completion.usage,
        )
