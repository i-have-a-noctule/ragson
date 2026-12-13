from abc import abstractmethod
from typing import ClassVar, final

from ragson_sdk.chunks.schemas import EvidenceVerdict, RetrievedChunk
from ragson_sdk.core.component import ModelBackedComponent
from ragson_sdk.core.latency import measure_latency
from ragson_sdk.core.logging import get_logger
from ragson_sdk.core.ranking import ensure_unit_interval_scores, ranked_by_relevance
from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.reranking.errors import RerankingFailedError, RerankResponseParseError
from ragson_sdk.reranking.schemas import (
    PassageJudgment,
    PassageScoring,
    RerankerName,
    RerankRequest,
    RerankResult,
    RerankStatus,
)
from ragson_sdk.tracing.payloads import observation_usage
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest

UNJUDGED_SCORE = 0.0

logger = get_logger(__name__)


class Reranker(ModelBackedComponent):
    family: ClassVar[str] = "reranking"
    name: ClassVar[RerankerName]
    unjudged_verdict: ClassVar[EvidenceVerdict | None] = None

    @final
    async def rerank(self, request: RerankRequest) -> RerankResult:
        if not request.chunks:
            return RerankResult(
                reranker=self.name,
                model=self.model_name,
                status=RerankStatus.RERANKED,
                chunks=(),
                candidates=(),
            )
        span = SpanRequest(
            name=self.span_name(self.name),
            input=request.query,
            metadata={
                "component": self.name,
                "model": self.model_name,
                "candidates": len(request.chunks),
                "top_k": request.top_k,
            },
        )
        with self._tracing.span(span) as observation:
            with measure_latency("reranking"):
                result = await self._reranked_or_fallback(request)
            observation.update(
                ObservationUpdate(
                    metadata={
                        "status": result.status.value,
                        "error": result.error,
                        "kept": len(result.chunks),
                    },
                    usage=observation_usage(result.usage),
                )
            )
            return result

    @final
    async def _reranked_or_fallback(self, request: RerankRequest) -> RerankResult:
        try:
            scoring = await self._score(request)
        except RerankingFailedError as error:
            logger.warning(
                "rerank_fallback_applied",
                reranker=self.name,
                chunk_count=len(request.chunks),
                error=str(error),
            )
            return self._fallback_result(request, error)
        rescored = ranked_by_relevance(
            self._rescored(chunk, scoring.judgments.get(chunk.chunk_id)) for chunk in request.chunks
        )
        ensure_unit_interval_scores(rescored, component=self.name)
        return RerankResult(
            reranker=self.name,
            model=self.model_name,
            status=RerankStatus.RERANKED,
            chunks=rescored[: request.top_k],
            candidates=rescored,
            usage=scoring.usage,
        )

    @final
    def _fallback_result(self, request: RerankRequest, error: RerankingFailedError) -> RerankResult:
        fallback_order = tuple(
            chunk.model_copy(
                update={"signals": chunk.signals.model_copy(update={"ranking_fallback": True})}
            )
            for chunk in request.chunks
        )
        return RerankResult(
            reranker=self.name,
            model=self.model_name,
            status=RerankStatus.FALLBACK,
            chunks=fallback_order[: request.top_k],
            candidates=fallback_order,
            error=str(error),
            usage=error.usage if isinstance(error, RerankResponseParseError) else ModelUsage(),
        )

    @final
    def _rescored(self, chunk: RetrievedChunk, judgment: PassageJudgment | None) -> RetrievedChunk:
        signals = chunk.signals.model_copy(
            update={
                "retrieval_score": chunk.score,
                "evidence_verdict": judgment.verdict if judgment else self.unjudged_verdict,
                "evidence_reason": judgment.reason if judgment else None,
            }
        )
        return chunk.model_copy(
            update={"score": judgment.score if judgment else UNJUDGED_SCORE, "signals": signals}
        )

    @abstractmethod
    async def _score(self, request: RerankRequest) -> PassageScoring: ...
