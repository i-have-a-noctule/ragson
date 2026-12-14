from abc import abstractmethod
from collections.abc import Sequence
from datetime import UTC, datetime
from time import perf_counter
from typing import ClassVar, final

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.component import Component
from ragson_sdk.core.latency import elapsed_milliseconds_since
from ragson_sdk.core.ranking import ensure_unit_interval_scores, ranked_by_relevance
from ragson_sdk.retrieval.schemas import Ranking, RetrievalRequest, RetrievalResult, RetrieverName
from ragson_sdk.tracing.payloads import observation_usage, retrieval_payload
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest


class Retriever(Component):
    family: ClassVar[str] = "retrieval"
    name: ClassVar[RetrieverName]

    @final
    async def retrieve(self, request: RetrievalRequest) -> RetrievalResult:
        span = SpanRequest(
            name=self.span_name(self.name),
            input=request.query,
            metadata={
                "component": self.name,
                "knowledge_base_ids": list(request.knowledge_base_ids),
                "top_k": request.top_k,
                "index_id": request.index_id,
                "concept_filter": request.concept_filter.model_dump(mode="json")
                if request.concept_filter
                else None,
            },
        )
        with self._tracing.span(span) as observation:
            started = perf_counter()
            ranking = await self._retrieve(request)
            candidates = ranked_by_relevance(_within_filter(ranking.candidates, request))
            ensure_unit_interval_scores(candidates, component=self.name)
            result = RetrievalResult(
                retriever=self.name,
                top_k=request.top_k,
                chunks=candidates[: request.top_k],
                candidates=candidates,
                latency_ms=elapsed_milliseconds_since(started),
                details=ranking.details,
                usage=ranking.usage,
            )
            observation.update(
                ObservationUpdate(
                    metadata=retrieval_payload(result), usage=observation_usage(result.usage)
                )
            )
            return result

    @abstractmethod
    async def _retrieve(self, request: RetrievalRequest) -> Ranking: ...


def _within_filter(
    candidates: Sequence[RetrievedChunk], request: RetrievalRequest
) -> Sequence[RetrievedChunk]:
    concept_filter = request.concept_filter
    if concept_filter is None:
        return candidates
    now = datetime.now(UTC)
    return [chunk for chunk in candidates if concept_filter.matches(chunk, now=now)]
