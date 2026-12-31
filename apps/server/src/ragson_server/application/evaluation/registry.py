from collections.abc import Callable, Mapping
from dataclasses import dataclass

from ragson_sdk.evaluation.base import Gate, Metric
from ragson_sdk.evaluation.gates import (
    HallucinationDetectorGate,
    RetrievalAnswerMismatchGate,
    UnsupportedFiguresGate,
)
from ragson_sdk.evaluation.metrics.context import (
    HallucinatedCharacterFraction,
    OverRefusal,
    QuestionContextSimilarity,
)
from ragson_sdk.evaluation.metrics.grounding import (
    CitationsOutsideContextCount,
    SentenceSupport,
    UnsupportedFigureCount,
)
from ragson_sdk.evaluation.metrics.judged import (
    JudgedCompleteness,
    JudgedCorrectness,
    JudgedFaithfulness,
    JudgedRelevance,
)
from ragson_sdk.evaluation.metrics.retrieval import (
    HitRateAtK,
    MeanReciprocalRank,
    NormalizedDiscountedCumulativeGain,
    PrecisionAtK,
    RougeL,
    SourceRecall,
    TokenRecall,
)
from ragson_sdk.evaluation.metrics.tool_use import (
    DuplicateSearchCount,
    EvidencePathScore,
    ToolCallCount,
)
from ragson_sdk.evaluation.schemas import GateName, MetricName
from ragson_server.config import Settings


@dataclass(frozen=True, slots=True)
class EvaluationBuildContext:
    settings: Settings


def _over_refusal(context: EvaluationBuildContext) -> Metric:
    return OverRefusal(
        minimum_context_similarity=context.settings.evaluation_over_refusal_context_similarity
    )


def _hallucination_detector_gate(context: EvaluationBuildContext) -> Gate:
    return HallucinationDetectorGate(
        maximum_fraction=context.settings.evaluation_maximum_hallucinated_fraction
    )


def _retrieval_answer_mismatch_gate(context: EvaluationBuildContext) -> Gate:
    return RetrievalAnswerMismatchGate(
        minimum_similarity=context.settings.evaluation_minimum_context_similarity
    )


# The scorecard columns follow this order. Cross-strategy agreement compares runs, not one answer.
METRIC_BUILDERS: Mapping[MetricName, Callable[[EvaluationBuildContext], Metric]] = {
    "unsupported_figure_count": lambda _context: UnsupportedFigureCount(),
    "hallucinated_character_fraction": lambda _context: HallucinatedCharacterFraction(),
    "sentence_support": lambda _context: SentenceSupport(),
    "citations_outside_context_count": lambda _context: CitationsOutsideContextCount(),
    "question_context_similarity": lambda _context: QuestionContextSimilarity(),
    "over_refusal": _over_refusal,
    "tool_call_count": lambda _context: ToolCallCount(),
    "duplicate_search_count": lambda _context: DuplicateSearchCount(),
    "evidence_path_score": lambda _context: EvidencePathScore(),
    "correctness_probability": lambda _context: JudgedCorrectness(),
    "answer_completeness": lambda _context: JudgedCompleteness(),
    "context_faithfulness": lambda _context: JudgedFaithfulness(),
    "question_relevance": lambda _context: JudgedRelevance(),
    "token_recall": lambda _context: TokenRecall(),
    "source_recall": lambda _context: SourceRecall(),
    "mean_reciprocal_rank": lambda _context: MeanReciprocalRank(),
    "normalized_discounted_cumulative_gain": lambda _context: NormalizedDiscountedCumulativeGain(),
    "rouge_l_f1": lambda _context: RougeL(),
    "hit_rate_at_k": lambda _context: HitRateAtK(),
    "precision_at_k": lambda _context: PrecisionAtK(),
}

GATE_BUILDERS: Mapping[GateName, Callable[[EvaluationBuildContext], Gate]] = {
    "unsupported_figures": lambda _context: UnsupportedFiguresGate(),
    "hallucination_detector": _hallucination_detector_gate,
    "retrieval_answer_mismatch": _retrieval_answer_mismatch_gate,
}
