import json

import pytest
from pydantic import ValidationError

from ragson_sdk.strategies.schemas import SimpleParameters
from ragson_server.application.jobs.legacy_experiments import (
    LegacyExperiment,
    experiment_from_legacy,
    legacy_contender_id,
)
from ragson_server.application.jobs.schemas import Experiment, RunStatus

GATE_PASS_RATE = {
    "mean": 0.5,
    "confidence_interval_low": 0.0,
    "confidence_interval_high": 1.0,
    "sample_count": 2,
}


def legacy_run(strategy: str, index_id: str) -> dict[str, object]:
    return {"strategy": strategy, "index_id": index_id, "status": "failed", "error": "llm down"}


def legacy_scorecard(strategy: str, index_id: str) -> dict[str, object]:
    return {
        "strategy": strategy,
        "index_id": index_id,
        "metrics": {"gate_pass_rate": GATE_PASS_RATE},
        "difference_from_baseline": {},
    }


LEGACY_EXPERIMENT_PAYLOAD: dict[str, object] = {
    "experiment_id": "legacy",
    "name": "Before contenders",
    "dataset_id": "demo",
    "dataset_name": "Demo questions",
    "knowledge_base_id": "demo_kb",
    "strategies": ["simple", "hybrid_bm25"],
    "index_ids": ["default"],
    "parameters": {"simple": {"top_k": 2}},
    "provider_selections": {"llm": {"connection_id": "builtin:fake", "model": "fake-chat"}},
    "execution_tuning": {
        "request_timeout_seconds": 60.0,
        "provider_max_attempts": 2,
        "max_concurrent_runs": 1,
        "random_seed": 7,
    },
    "baseline_strategy": "hybrid_bm25",
    "correctness_judge_configured": True,
    "cases": [
        {
            "case": {"case_id": "hybrid", "question": "q", "expected_answer": "a"},
            "category": None,
            "runs": [legacy_run("simple", "default"), legacy_run("hybrid_bm25", "default")],
        }
    ],
    "providers_used": [],
    "status": "completed",
    "scorecards": [legacy_scorecard("simple", "default")],
    "calibration": None,
    "created_at": "2026-10-16T03:30:00Z",
    "started_at": None,
    "finished_at": "2026-10-16T03:31:00Z",
}


def test_a_legacy_experiment_becomes_one_contender_per_strategy_and_index():
    payload = {
        **LEGACY_EXPERIMENT_PAYLOAD,
        "index_ids": ["default", "recursive-120-20"],
        "cases": [
            {
                "case": {"case_id": "hybrid", "question": "q", "expected_answer": "a"},
                "runs": [
                    legacy_run(strategy, index_id)
                    for strategy in ("simple", "hybrid_bm25")
                    for index_id in ("default", "recursive-120-20")
                ],
            }
        ],
        "scorecards": [legacy_scorecard("hybrid_bm25", "recursive-120-20")],
    }

    experiment = experiment_from_legacy(LegacyExperiment.model_validate_json(json.dumps(payload)))

    assert [
        (contender.contender_id, contender.strategy, contender.index_id)
        for contender in experiment.contenders
    ] == [
        ("simple-default", "simple", "default"),
        ("simple-recursive-120-20", "simple", "recursive-120-20"),
        ("hybrid_bm25-default", "hybrid_bm25", "default"),
        ("hybrid_bm25-recursive-120-20", "hybrid_bm25", "recursive-120-20"),
    ]
    assert all(
        contender.parameters.parameters_of("simple") == SimpleParameters(top_k=2)
        for contender in experiment.contenders
    )
    assert all(
        contender.provider_selections == experiment.provider_selections
        for contender in experiment.contenders
    )
    assert experiment.baseline_contender_id == "hybrid_bm25-default"
    (case_result,) = experiment.cases
    assert [run.contender_id for run in case_result.runs] == [
        contender.contender_id for contender in experiment.contenders
    ]
    assert all(run.status is RunStatus.FAILED for run in case_result.runs)
    (scorecard,) = experiment.scorecards
    assert scorecard.contender_id == "hybrid_bm25-recursive-120-20"
    assert scorecard.metrics["gate_pass_rate"].mean == 0.5
    assert (experiment.testset_id, experiment.testset_name) == ("demo", "Demo questions")
    assert Experiment.model_validate_json(experiment.model_dump_json()) == experiment
    saved_before_the_testset_rename = json.loads(experiment.model_dump_json())
    saved_before_the_testset_rename["dataset_id"] = saved_before_the_testset_rename.pop(
        "testset_id"
    )
    saved_before_the_testset_rename["dataset_name"] = saved_before_the_testset_rename.pop(
        "testset_name"
    )
    assert Experiment.model_validate(saved_before_the_testset_rename) == experiment


def test_legacy_contender_ids_keep_only_the_allowed_characters():
    assert legacy_contender_id("simple", "recursive 1000/200") == "simple-recursive-1000-200"
    assert len(legacy_contender_id("simple", "x" * 100)) == 64


def test_a_payload_of_neither_shape_is_not_a_legacy_experiment():
    with pytest.raises(ValidationError):
        LegacyExperiment.model_validate_json(json.dumps({"knowledge_base_ids": ["demo_kb"]}))
