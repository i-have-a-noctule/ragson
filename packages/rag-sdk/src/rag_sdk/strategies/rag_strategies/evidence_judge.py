from typing_extensions import override

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.core.schemas import JsonObject
from rag_sdk.reranking.schemas import RerankResult
from rag_sdk.strategies.base import RerankAndAnswerStrategy
from rag_sdk.strategies.schemas import StrategyRequirement


class EvidenceJudgeRAGStrategy(RerankAndAnswerStrategy):
    name = "evidence_judge"
    requirements = frozenset({StrategyRequirement.EVIDENCE_JUDGE})
    rerank_step_name = "rerank.evidence_judge"

    @override
    def _rerank_details(
        self,
        reranking: RerankResult,
        eligible: tuple[RetrievedChunk, ...],
        selected: tuple[RetrievedChunk, ...],
    ) -> JsonObject:
        return {
            "model": reranking.model,
            "judged": sum(1 for chunk in selected if chunk.signals.evidence_verdict is not None),
            "dropped_irrelevant": len(reranking.candidates) - len(eligible),
            "selected": len(selected),
        }
