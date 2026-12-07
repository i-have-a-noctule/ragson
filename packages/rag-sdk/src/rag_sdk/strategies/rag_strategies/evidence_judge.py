from typing import override

from rag_sdk.core.schemas import JsonObject
from rag_sdk.reranking.schemas import RerankResult
from rag_sdk.selection.schemas import ContextSelectorName
from rag_sdk.strategies.base import RerankAndAnswerStrategy
from rag_sdk.strategies.pipeline import (
    ANSWER,
    BM25,
    FUSION,
    SELECT,
    VECTOR,
    ModelCallSpec,
    PipelineStageSpec,
)
from rag_sdk.strategies.schemas import ContextSelection, StrategyRequirement

EVIDENCE_JUDGE = PipelineStageSpec(
    id="judge",
    label="Evidence judge",
    kind="scoring",
    model_call=ModelCallSpec(
        role="once",
        does="Judges each candidate for relevance, trust tier, status and staleness.",
    ),
    parameter_names=("judge_candidate_count", "drop_irrelevant_passages"),
)


class EvidenceJudgeRAGStrategy(RerankAndAnswerStrategy):
    name = "evidence_judge"
    label = "Evidence judge"
    short_label = "Judge"
    description = "An LLM judge weighs relevance, trust tier, status and staleness."
    pipeline = ((VECTOR, BM25), (FUSION,), (EVIDENCE_JUDGE,), (SELECT,), (ANSWER,))
    requirements = frozenset({StrategyRequirement.EVIDENCE_JUDGE})
    rerank_step_name = "rerank.evidence_judge"

    @override
    def _rerank_details(self, reranking: RerankResult, selection: ContextSelection) -> JsonObject:
        selected = selection.passages
        return {
            "model": reranking.model,
            "judged": sum(1 for chunk in selected if chunk.signals.evidence_verdict is not None),
            "dropped_irrelevant": sum(
                result.dropped
                for result in selection.results
                if result.selector is ContextSelectorName.JUDGED_RELEVANCE
            ),
            "selected": len(selected),
        }
