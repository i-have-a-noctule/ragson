from ragson_server.application.evaluation.registry import (
    GATE_BUILDERS,
    METRIC_BUILDERS,
    EvaluationBuildContext,
)
from tests.conftest import build_harness

SCORECARD_METRIC_ORDER = [
    "unsupported_figure_count",
    "hallucinated_character_fraction",
    "sentence_support",
    "citations_outside_context_count",
    "question_context_similarity",
    "over_refusal",
    "tool_call_count",
    "duplicate_search_count",
    "evidence_path_score",
    "correctness_probability",
    "answer_completeness",
    "context_faithfulness",
    "question_relevance",
    "token_recall",
    "source_recall",
    "mean_reciprocal_rank",
    "normalized_discounted_cumulative_gain",
    "rouge_l_f1",
    "hit_rate_at_k",
    "precision_at_k",
]


async def test_each_registered_builder_builds_the_metric_or_gate_it_names(tmp_path):
    context = EvaluationBuildContext(settings=build_harness(tmp_path).settings)

    assert list(METRIC_BUILDERS) == SCORECARD_METRIC_ORDER
    for name, build_metric in METRIC_BUILDERS.items():
        assert build_metric(context).name == name
    for name, build_gate in GATE_BUILDERS.items():
        assert build_gate(context).name == name
