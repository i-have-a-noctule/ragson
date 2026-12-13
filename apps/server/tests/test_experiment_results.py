import pytest
from pydantic import ValidationError

from ragson_sdk.core.schemas import ModelUsage
from ragson_sdk.core.usage_recording import record_usage
from ragson_sdk.evaluation.errors import AnswerJudgeError
from ragson_sdk.evaluation.schemas import (
    AnswerEvaluation,
    AnswerEvaluationRequest,
    EvaluationCase,
    MetricSummary,
    StrategyScorecard,
)
from ragson_sdk.language_models.errors import LanguageModelRequestError
from ragson_sdk.strategies.schemas import RAGResult, StrategyParameterSet
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.jobs import service as jobs_service
from ragson_server.application.jobs.registry import JobRegistry
from ragson_server.application.jobs.schemas import (
    Contender,
    EvaluationCaseResult,
    Experiment,
    JobStatus,
    RunStatus,
    StrategyRun,
)
from ragson_server.application.jobs.service import (
    INTERRUPTED_RUN_ERROR,
    RESULT_NOT_SAVED_REASON,
    build_experiment_comparison,
    load_experiment,
    stored_experiment,
    submit_experiment_job,
)
from ragson_server.application.providers.role_schemas import ProviderSelections
from ragson_server.infrastructure.app_database.base import ExperimentStore
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.infrastructure.app_database.schemas import StoredExperiment
from tests.conftest import build_harness
from tests.test_jobs_registry import (
    TESTSET,
    experiment_execution,
    experiment_request,
    finished_experiment,
    submit,
    wait_for_experiment,
)

SIMILARITY_USAGE = ModelUsage(prompt_tokens=3, cost_usd=0.25)
JUDGE_USAGE = ModelUsage(prompt_tokens=1, cost_usd=0.5)


class FailingFinalSaveStore:
    """Fails every save of a settled experiment the given number of times."""

    def __init__(self, store: ExperimentStore, *, failures: int) -> None:
        self._store = store
        self._failures_left = failures
        self.final_attempts = 0

    async def save(self, experiment: StoredExperiment) -> None:
        if experiment.summary.status == JobStatus.COMPLETED:
            self.final_attempts += 1
            if self._failures_left:
                self._failures_left -= 1
                raise AppDatabaseError("database is locked")
        await self._store.save(experiment)


async def submitted_with_store(tmp_path, store: FailingFinalSaveStore) -> Experiment:
    harness = build_harness(tmp_path)
    request = experiment_request("only")
    return submit_experiment_job(
        JobRegistry(),
        request,
        testset=TESTSET,
        knowledge_bases_directory=harness.settings.knowledge_bases_directory,
        execution=await experiment_execution(request, await harness.batch_execution()),
        store=store,
        leases=ClientLeases(),
    )


async def test_a_result_that_can_not_be_saved_fails_the_experiment(tmp_path, monkeypatch):
    monkeypatch.setattr(jobs_service, "FINAL_SAVE_RETRY_DELAY_SECONDS", 0.0)
    harness = build_harness(tmp_path)
    store = FailingFinalSaveStore(harness.app_database.experiments, failures=99)

    experiment = await wait_for_experiment(await submitted_with_store(tmp_path, store))

    assert store.final_attempts == jobs_service.FINAL_SAVE_ATTEMPTS
    assert experiment.status is JobStatus.FAILED
    assert experiment.error == RESULT_NOT_SAVED_REASON


async def test_a_final_save_that_fails_once_is_retried(tmp_path, monkeypatch):
    monkeypatch.setattr(jobs_service, "FINAL_SAVE_RETRY_DELAY_SECONDS", 0.0)
    harness = build_harness(tmp_path)
    store = FailingFinalSaveStore(harness.app_database.experiments, failures=1)

    experiment = await wait_for_experiment(await submitted_with_store(tmp_path, store))

    assert store.final_attempts == 2
    assert experiment.status is JobStatus.COMPLETED
    assert experiment.error is None


async def test_an_interrupted_experiment_fails_its_unfinished_runs(tmp_path):
    store = build_harness(tmp_path).app_database.experiments
    run = StrategyRun(
        contender_id="simple", strategy="simple", index_id="default", status=RunStatus.RUNNING
    )
    interrupted = finished_experiment(JobStatus.RUNNING).model_copy(
        update={
            "cases": [
                EvaluationCaseResult(
                    case=EvaluationCase(case_id="first", question="q", expected_answer="a"),
                    runs=[run, run.model_copy(update={"status": RunStatus.DONE})],
                )
            ]
        }
    )
    await store.save(stored_experiment(interrupted))

    loaded = await load_experiment(JobRegistry(), store, interrupted.experiment_id)

    unfinished, done = loaded.cases[0].runs
    assert (unfinished.status, unfinished.error) == (RunStatus.FAILED, INTERRUPTED_RUN_ERROR)
    assert done.status is RunStatus.DONE


def test_an_experiment_refuses_a_repeated_case():
    with pytest.raises(ValidationError, match="case_ids"):
        experiment_request("only", case_ids=["first", "first"])


async def test_a_failed_run_keeps_the_usage_it_spent(tmp_path, monkeypatch):
    harness = build_harness(tmp_path)

    async def spends_then_fails(*_arguments, **_keywords) -> RAGResult:
        record_usage(ModelUsage(prompt_tokens=7, cost_usd=0.5))
        raise LanguageModelRequestError("llm down")

    monkeypatch.setattr(jobs_service, "execute_query", spends_then_fails)
    request = experiment_request("only")
    execution = await experiment_execution(request, await harness.batch_execution())

    experiment = await wait_for_experiment(submit(harness, request, execution))

    for case_result in experiment.cases:
        (run,) = case_result.runs
        assert run.status is RunStatus.FAILED
        assert run.usage == ModelUsage(prompt_tokens=7, cost_usd=0.5)


async def test_an_answer_the_evaluator_could_not_score_still_counts_in_latency(
    tmp_path, monkeypatch
):
    harness = build_harness(tmp_path)
    batch = await harness.batch_execution()
    evaluate = batch.evaluator.evaluate

    async def fails_on_the_second_case(request: AnswerEvaluationRequest) -> AnswerEvaluation:
        if request.case is not None and request.case.case_id == "second":
            raise AnswerJudgeError("judge down")
        return await evaluate(request)

    monkeypatch.setattr(batch.evaluator, "evaluate", fails_on_the_second_case)
    request = experiment_request("only")

    experiment = await wait_for_experiment(
        submit(harness, request, await experiment_execution(request, batch))
    )

    (scorecard,) = experiment.scorecards
    assert scorecard.metrics["latency_ms"].sample_count == 2
    assert scorecard.metrics["gate_pass_rate"].sample_count == 1


async def test_a_rerank_fallback_reaches_the_scorecard(tmp_path, monkeypatch):
    harness = build_harness(tmp_path)
    execute_query = jobs_service.execute_query

    async def falls_back(*arguments, **keywords) -> RAGResult:
        result = await execute_query(*arguments, **keywords)
        return result.model_copy(update={"fallbacks": ("rerank.llm: down",)})

    monkeypatch.setattr(jobs_service, "execute_query", falls_back)
    request = experiment_request("only")
    execution = await experiment_execution(request, await harness.batch_execution())

    experiment = await wait_for_experiment(submit(harness, request, execution))

    (scorecard,) = experiment.scorecards
    assert scorecard.fallback_runs == 2


async def test_the_judge_record_prices_the_context_similarity_embeddings(tmp_path, monkeypatch):
    harness = build_harness(tmp_path)
    batch = await harness.batch_execution()
    evaluate = batch.evaluator.evaluate

    async def billed(request: AnswerEvaluationRequest) -> AnswerEvaluation:
        evaluation = await evaluate(request)
        return evaluation.model_copy(
            update={"judge_usage": JUDGE_USAGE, "context_similarity_usage": SIMILARITY_USAGE}
        )

    monkeypatch.setattr(batch.evaluator, "evaluate", billed)
    request = experiment_request("only")

    experiment = await wait_for_experiment(
        submit(harness, request, await experiment_execution(request, batch))
    )

    assert experiment.judge is not None
    assert experiment.judge.cost_usd == pytest.approx(2 * (0.25 + 0.5))


def _scorecard(contender_id: str, cost_usd: float) -> StrategyScorecard:
    return StrategyScorecard(
        contender_id=contender_id,
        strategy="simple",
        index_id="default",
        metrics={
            "cost_usd": MetricSummary(
                mean=cost_usd,
                confidence_interval_low=cost_usd,
                confidence_interval_high=cost_usd,
                sample_count=1,
            )
        },
    )


def _compared(contender_id: str, top_k: int, cost_usd: float) -> Experiment:
    contender = Contender(
        contender_id=contender_id,
        strategy="simple",
        index_id="default",
        parameters=StrategyParameterSet.model_validate({"simple": {"top_k": top_k}}),
        provider_selections=ProviderSelections(),
    )
    return finished_experiment(JobStatus.COMPLETED).model_copy(
        update={"contenders": [contender], "scorecards": [_scorecard(contender_id, cost_usd)]}
    )


def test_a_comparison_keeps_small_cost_deltas_and_flags_changed_settings():
    baseline = _compared("narrow", top_k=1, cost_usd=0.00001)
    same_settings = _compared("again", top_k=1, cost_usd=0.00003)
    other_settings = _compared("wide", top_k=5, cost_usd=0.00003)

    (same,) = build_experiment_comparison(baseline, same_settings).scorecard_differences
    (other,) = build_experiment_comparison(baseline, other_settings).scorecard_differences

    assert same.metric_deltas["cost_usd"] == pytest.approx(0.00002)
    assert same.configuration_changed is False
    assert other.configuration_changed is True
