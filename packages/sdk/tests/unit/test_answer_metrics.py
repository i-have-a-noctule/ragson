"""The scores of an answer and their summary.

Catches:
- a metric that gives more points to the worse contender
- a percentile chart where the slowest answers look faster than the median
- a stage that disappears from the latency of a contender
- a difference from the baseline that compares two different questions
- an answer that the judge could not score and that counts as a wrong one
- a saved Agentic run that loses its tool metrics when it is scored again
- a second grep in another folder that counts as a repeated search
"""

from datetime import UTC, datetime

import pytest
from hypothesis import given
from hypothesis import strategies as st

from ragson_sdk.chunks.schemas import AgentToolName, ChunkSignals, RetrievedChunk
from ragson_sdk.core.schemas import JsonObject, TokenUsage
from ragson_sdk.evaluation.aggregation import (
    area_under_roc_curve,
    best_youden_threshold,
    build_scorecards,
    summarize,
)
from ragson_sdk.evaluation.base import Metric
from ragson_sdk.evaluation.metrics.retrieval import (
    HitRateAtK,
    MeanReciprocalRank,
    NormalizedDiscountedCumulativeGain,
    PrecisionAtK,
    RougeL,
    SourceRecall,
    TokenRecall,
)
from ragson_sdk.evaluation.metrics.tool_use import DuplicateSearchCount, EvidencePathScore
from ragson_sdk.evaluation.schemas import (
    AnswerEvaluation,
    EvaluationCase,
    EvaluationEvidence,
    ScoredAnswer,
    StrategyScorecard,
)
from ragson_sdk.strategies.schemas import RAGResult, TraceStep

EXPECTED = ("refund.md", "shipping.md")
RANK_METRICS = [
    pytest.param(MeanReciprocalRank(), id="mean_reciprocal_rank"),
    pytest.param(NormalizedDiscountedCumulativeGain(), id="ndcg"),
    pytest.param(SourceRecall(), id="source_recall"),
    pytest.param(PrecisionAtK(), id="precision_at_k"),
    pytest.param(HitRateAtK(), id="hit_rate_at_k"),
]


def source(position: int, path: str) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=f"{path}::{position}",
        knowledge_base_id="shop",
        concept_path=path,
        ordinal=position,
        text="text",
        content_hash="1",
        score=0.5,
    )


def evidence_of(
    paths: tuple[str, ...], *, answer: str = "", expected_answer: str = "Five days"
) -> EvaluationEvidence:
    return EvaluationEvidence(
        result=RAGResult(
            strategy="simple",
            query="How long?",
            knowledge_base_ids=("shop",),
            answer=answer,
            chunks=tuple(source(position, path) for position, path in enumerate(paths)),
            trace=(),
            token_usage=TokenUsage(),
            latency_ms=1,
            model="careful",
            created_at=datetime(2026, 1, 1, tzinfo=UTC),
        ),
        case=EvaluationCase(
            case_id="1",
            question="How long?",
            expected_answer=expected_answer,
            expected_source_paths=EXPECTED,
        ),
        answer_prose=answer,
        answer_is_refusal=False,
        unsupported_figures=(),
    )


def score(metric: Metric, evidence: EvaluationEvidence) -> float:
    value = metric.measure(evidence).value
    assert value is not None
    return value


def scored_answer(case_id: str, contender_id: str, **fields: object) -> ScoredAnswer:
    answer = {
        "case_id": case_id,
        "contender_id": contender_id,
        "strategy": "simple",
        "index_id": "default",
        "evaluation": None,
        "latency_ms": 100.0,
        "total_tokens": 10,
    }
    return ScoredAnswer.model_validate(answer | fields)


def judged(correctness: float | None) -> AnswerEvaluation:
    return AnswerEvaluation(
        passed=True, gates=(), reference_metrics={"correctness_probability": correctness}
    )


def scorecards_of(*answers: ScoredAnswer) -> dict[str, StrategyScorecard]:
    scorecards = build_scorecards(
        list(answers), "baseline", run_counts={"baseline": 2, "challenger": 2}, random_seed=1
    )
    return {scorecard.contender_id: scorecard for scorecard in scorecards}


@pytest.mark.parametrize("metric", RANK_METRICS)
@given(others=st.lists(st.sampled_from(["a.md", "b.md", "c.md"]), unique=True, min_size=1))
def test_a_better_rank_of_the_expected_source_never_lowers_a_score(
    metric: Metric, others: list[str]
):
    first = score(metric, evidence_of(("refund.md", *others)))
    last = score(metric, evidence_of((*others, "refund.md")))

    assert 0 <= last <= first <= 1


@pytest.mark.parametrize(
    ("metric", "value"),
    [
        (SourceRecall(), 0.5),
        (MeanReciprocalRank(), 0.5),
        (PrecisionAtK(), 0.3333),
        (HitRateAtK(), 1.0),
        # (1 / log2 3) / (1 + 1 / log2 3)
        (NormalizedDiscountedCumulativeGain(), 0.3869),
    ],
    ids=["recall", "reciprocal_rank", "precision", "hit_rate", "ndcg"],
)
def test_the_scores_of_one_expected_source_at_rank_two(metric: Metric, value: float):
    # A second passage of one source does not take a rank.
    evidence = evidence_of(("other.md", "other.md", "refund.md", "third.md"))

    assert round(score(metric, evidence), 4) == value


@pytest.mark.parametrize(
    ("answer", "token_recall", "rouge"),
    [
        ("A refund takes five days", 1.0, 1.0),
        ("five days", 0.5, 0.5714),
        ("The shipping cost is flat", 0.0, 0.0),
    ],
)
def test_the_word_scores_of_an_answer(answer: str, token_recall: float, rouge: float):
    evidence = evidence_of((), answer=answer, expected_answer="A refund takes five days")

    assert round(score(TokenRecall(), evidence), 4) == token_recall
    assert round(score(RougeL(), evidence), 4) == rouge


@given(values=st.lists(st.floats(0, 1e6), min_size=1, max_size=12))
def test_the_percentiles_rise_and_stay_inside_the_values(values: list[float]):
    summary = summarize(values, random_seed=1)

    percentiles = [summary.percentile_50, summary.percentile_90, summary.percentile_99]
    assert None not in percentiles
    assert [min(values), *percentiles, max(values)] == sorted(
        [min(values), *percentiles, max(values)], key=lambda value: value or 0.0
    )


def test_the_percentiles_of_ten_latencies():
    summary = summarize([float(value) for value in range(10, 0, -1)], random_seed=1)

    assert (summary.mean, summary.percentile_50) == (5.5, 5.5)
    assert summary.percentile_90 == pytest.approx(9.1)
    assert summary.percentile_99 == pytest.approx(9.91)
    assert summary.confidence_interval_low < 5.5 < summary.confidence_interval_high


def test_the_stages_of_a_contender_add_up_to_its_latency():
    cards = scorecards_of(
        scored_answer(
            "1", "baseline", latency_breakdown={"vector_search": 30.0, "answer_generation": 50.0}
        ),
        scored_answer("2", "baseline", latency_breakdown={"answer_generation": 90.0}),
    )

    means = {name: stage.mean for name, stage in cards["baseline"].stage_latency.items()}
    assert means == {"vector_search": 15.0, "answer_generation": 70.0, "unattributed": 15.0}


def test_the_difference_from_the_baseline_uses_only_the_shared_questions():
    cards = scorecards_of(
        scored_answer("1", "baseline", latency_ms=100.0),
        scored_answer("2", "baseline", latency_ms=900.0),
        scored_answer("1", "challenger", latency_ms=150.0),
    )

    assert cards["challenger"].difference_from_baseline["latency_ms"].mean == 50.0
    assert cards["baseline"].difference_from_baseline == {}


def test_an_answer_with_no_score_counts_in_the_total_and_not_in_the_mean():
    cards = scorecards_of(
        scored_answer("1", "baseline", evaluation=judged(0.8)),
        scored_answer("2", "baseline", evaluation=judged(None)),
    )

    correctness = cards["baseline"].metrics["correctness_probability"]
    assert (correctness.mean, correctness.sample_count, correctness.total_count) == (0.8, 1, 2)


@pytest.mark.parametrize(
    ("wrong", "right", "area", "threshold"),
    [
        ([0.8, 0.9], [0.1, 0.2], 1.0, 0.8),
        ([0.1, 0.2], [0.8, 0.9], 0.0, 0.1),
        ([0.5], [0.5], 0.5, 0.5),
        ([0.4, 0.9], [0.1, 0.4], 0.875, 0.4),
    ],
    ids=["perfect", "inverted", "tie", "overlap"],
)
def test_how_well_a_signal_finds_the_wrong_answers(
    wrong: list[float], right: list[float], area: float, threshold: float
):
    assert area_under_roc_curve(wrong, right) == area
    assert best_youden_threshold(wrong, right) == threshold


def agent_run(
    *calls: tuple[str, JsonObject], opened_with: AgentToolName = "read_file"
) -> EvaluationEvidence:
    """A run that opened refund.md and cites it beside shipping.md."""
    evidence = evidence_of((), answer="Five days [refund.md]. Flat [shipping.md].")
    opened = source(0, "refund.md").model_copy(
        update={"signals": ChunkSignals(found_by=opened_with)}
    )
    trace = tuple(
        TraceStep(step=f"agent.tool:{tool}", detail={"arguments": arguments}, latency_ms=1)
        for tool, arguments in calls
    )
    result = evidence.result.model_copy(
        update={"strategy": "just_grep", "trace": trace, "tool_reads": (opened,)}
    )
    return evidence.model_copy(update={"result": result})


@pytest.mark.parametrize(
    ("calls", "repeated"),
    [
        ([("grep", {"pattern": "a"}), ("grep", {"pattern": "a"})], 1.0),
        ([("grep", {"pattern": "a", "glob": "x/**"}), ("grep", {"pattern": "a"})], 0.0),
        (
            [
                ("grep", {"pattern": "a"}),
                ("grep", {"pattern": "a", "ignore_case": False, "output": "files"}),
            ],
            1.0,
        ),
        ([("search", {"query": "a"}), ("search", {"query": "a"})], 1.0),
        ([("glob", {"pattern": "a"}), ("glob", {"pattern": "a"})], 0.0),
    ],
    ids=[
        "same grep",
        "grep in another folder",
        "same grep shown in another way",
        "search of a saved run",
        "glob",
    ],
)
def test_only_a_search_for_the_same_text_in_the_same_files_is_a_repeated_one(
    calls: list[tuple[str, JsonObject]], repeated: float
):
    assert score(DuplicateSearchCount(), agent_run(*calls)) == repeated


@pytest.mark.parametrize("opened_with", ["read_file", "read_concept"])
def test_a_cited_file_counts_when_the_agent_opened_it(opened_with: AgentToolName):
    assert score(EvidencePathScore(), agent_run(opened_with=opened_with)) == 0.5
