from typing import override

from rag_sdk.core.latency import measure_latency
from rag_sdk.core.logging import get_logger
from rag_sdk.core.schemas import ModelUsage
from rag_sdk.fusion.base import RankFusion
from rag_sdk.fusion.schemas import FusionRequest
from rag_sdk.language_models.base import LanguageModel
from rag_sdk.language_models.errors import JsonOutputParseError
from rag_sdk.language_models.json_output import parse_json_string_array
from rag_sdk.language_models.schemas import ChatMessage, CompletionRequest
from rag_sdk.retrieval.base import Retriever
from rag_sdk.retrieval.prompts import QueryVariantsPrompt, QueryVariantsRequest
from rag_sdk.retrieval.retrievers.hybrid import ranked_lists_of, total_usage
from rag_sdk.retrieval.schemas import (
    FusionDetails,
    QueryExpansionConfig,
    QueryExpansionDetails,
    Ranking,
    RetrievalRequest,
    RetrieverName,
)
from rag_sdk.tracing.base import TracingRuntime

logger = get_logger(__name__)


class QueryExpansionRetriever(Retriever):
    name = RetrieverName.QUERY_EXPANSION

    def __init__(
        self,
        *,
        language_model: LanguageModel,
        base_retriever: Retriever,
        rank_fusion: RankFusion,
        config: QueryExpansionConfig,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._language_model = language_model
        self._base_retriever = base_retriever
        self._rank_fusion = rank_fusion
        self._config = config
        self._prompt = QueryVariantsPrompt()

    @override
    def _retrieve(self, request: RetrievalRequest) -> Ranking:
        with measure_latency("query_rewriting"):
            variants, expansion_usage = self._query_variants(request.query)
        searches_original_query = self._config.include_original_query or not variants
        query_texts = (request.query, *variants) if searches_original_query else variants
        results = [
            self._base_retriever.retrieve(
                request.model_copy(
                    update={"query": query_text, "top_k": self._config.candidate_count_per_query}
                )
            )
            for query_text in query_texts
        ]
        with measure_latency("candidate_ranking"):
            fused = self._rank_fusion.fuse(
                FusionRequest(ranked_lists=tuple(result.chunks for result in results))
            )
        return Ranking(
            candidates=fused.chunks,
            details=QueryExpansionDetails(
                requested_variants=self._config.variant_count,
                variants=variants,
                fusion=FusionDetails(
                    method=self._rank_fusion.name,
                    smoothing_constant=self._rank_fusion.smoothing_constant,
                    ranked_lists=ranked_lists_of(results, query_texts),
                ),
            ),
            usage=expansion_usage.plus(total_usage(results)),
        )

    def _query_variants(self, query: str) -> tuple[tuple[str, ...], ModelUsage]:
        prompt_request = QueryVariantsRequest(query=query, variant_count=self._config.variant_count)
        completion = self._language_model.complete(
            CompletionRequest(
                messages=(ChatMessage.user(self._prompt.generate(prompt_request)),),
                prompt_name=self._prompt.name.value,
            )
        )
        try:
            variants = parse_json_string_array(completion.content)
        except JsonOutputParseError:
            logger.warning(
                "query_expansion_fallback_applied", requested_count=self._config.variant_count
            )
            return (), completion.usage
        return tuple(variants), completion.usage
