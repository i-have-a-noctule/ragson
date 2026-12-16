from typing import override

from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.reranking.rerankers.evidence_judge import EvidenceJudgeReranker
from ragson_sdk.reranking.schemas import RerankResult
from ragson_sdk.selection.schemas import ContextSelectorName
from ragson_sdk.strategies.base import RerankAndAnswerStrategy
from ragson_sdk.strategies.pipeline import (
    ANSWER,
    BM25_WORD_SPLIT_LIMIT,
    HYBRID_BM25,
    HYBRID_FUSION,
    HYBRID_VECTOR,
    SELECT,
    ModelCallSpec,
    PipelineStageSpec,
)
from ragson_sdk.strategies.schemas import ContextSelection, StrategyRequirement

EVIDENCE_JUDGE = PipelineStageSpec(
    id="judge",
    label="Evidence judge",
    kind="scoring",
    model_call=ModelCallSpec(
        role="once",
        does="Judges each candidate for relevance, trust tier, status and staleness.",
    ),
    parameter_names=("judge_candidate_count", "drop_irrelevant_passages", "judge_temperature"),
)


class EvidenceJudgeRAGStrategy(RerankAndAnswerStrategy):
    name = "evidence_judge"
    label = "Evidence judge"
    short_label = "Judge"
    description = (
        f"An LLM judge weighs relevance, trust tier, status and staleness. {BM25_WORD_SPLIT_LIMIT}"
    )
    pipeline = (
        (HYBRID_VECTOR, HYBRID_BM25),
        (HYBRID_FUSION,),
        (EVIDENCE_JUDGE,),
        (SELECT,),
        (ANSWER,),
    )
    requirements = frozenset({StrategyRequirement.EVIDENCE_JUDGE})

    @override
    def _rerank_details(self, reranking: RerankResult, selection: ContextSelection) -> JsonObject:
        selected = selection.passages
        return {
            "model": reranking.model,
            "judged": sum(
                1
                for chunk in selected
                if chunk.signals.evidence_verdict
                not in (None, EvidenceJudgeReranker.unjudged_verdict)
            ),
            "dropped_irrelevant": sum(
                result.dropped
                for result in selection.results
                if result.selector is ContextSelectorName.JUDGED_RELEVANCE
            ),
            "selected": len(selected),
        }
