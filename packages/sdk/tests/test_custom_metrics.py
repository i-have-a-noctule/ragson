import pytest
from pydantic import ValidationError

from ragson_sdk.evaluation.aggregation import build_scorecards
from ragson_sdk.evaluation.schemas import (
    AnswerEvaluation,
    MetricSummary,
    ScoredAnswer,
    StrategyScorecard,
)

RANDOM_SEED = 20261211
SUMMARY = MetricSummary(
    mean=0.5, confidence_interval_low=0.4, confidence_interval_high=0.6, sample_count=2
)


def scored_answer(case_id: str, custom_score: float | None) -> ScoredAnswer:
    return ScoredAnswer(
        case_id=case_id,
        contender_id="baseline",
        strategy="simple",
        index_id="default",
        evaluation=AnswerEvaluation(
            passed=True, gates=(), custom_metrics={"custom:concise": custom_score}
        ),
        latency_ms=100.0,
        total_tokens=10,
    )


def test_a_scorecard_accepts_a_custom_metric_key():
    scorecard = StrategyScorecard.model_validate(
        {
            "contender_id": "baseline",
            "strategy": "simple",
            "index_id": "default",
            "metrics": {"custom:concise": SUMMARY.model_dump()},
        }
    )

    assert "custom:concise" in scorecard.metrics


def test_a_scorecard_rejects_a_custom_key_without_an_evaluator():
    with pytest.raises(ValidationError):
        StrategyScorecard.model_validate(
            {
                "contender_id": "baseline",
                "strategy": "simple",
                "index_id": "default",
                "metrics": {"custom:": SUMMARY.model_dump()},
            }
        )


def test_an_evaluation_without_custom_fields_still_validates():
    evaluation = AnswerEvaluation.model_validate({"passed": True, "gates": []})

    assert evaluation.custom_metrics == {}
    assert evaluation.custom_usage is None


def test_scorecards_summarize_the_custom_scores_that_were_measured():
    (scorecard,) = build_scorecards(
        [scored_answer("first", 1.0), scored_answer("second", None)],
        "baseline",
        run_counts={"baseline": 2},
        random_seed=RANDOM_SEED,
    )

    assert scorecard.metrics["custom:concise"].mean == pytest.approx(1.0)
    assert scorecard.metrics["custom:concise"].sample_count == 1
