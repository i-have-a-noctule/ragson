from ragson_sdk.evaluation.aggregation import CORRECTNESS_THRESHOLD
from ragson_server.application.experiment_reports.schemas import ScoringRule
from ragson_server.application.jobs.schemas import Experiment, RunStatus, StrategyRun

FINISHED_RUN_STATUSES = frozenset({RunStatus.DONE, RunStatus.FAILED})
FAILED_RUN_QUALITY = 0.0
PASSED_RUN_QUALITY = 1.0


def scoring_rule_of(experiment: Experiment) -> ScoringRule:
    return ScoringRule.JUDGE if experiment.correctness_judge_configured else ScoringRule.GATES


def is_finished(run: StrategyRun) -> bool:
    awaits_its_evaluation = (
        run.status == RunStatus.DONE and run.evaluation is None and run.evaluation_error is None
    )
    return run.status in FINISHED_RUN_STATUSES and not awaits_its_evaluation


def quality_of(run: StrategyRun, rule: ScoringRule) -> float | None:
    if run.status == RunStatus.FAILED:
        return FAILED_RUN_QUALITY
    evaluation = run.evaluation
    if run.status != RunStatus.DONE or evaluation is None:
        return None
    if rule == ScoringRule.GATES:
        return PASSED_RUN_QUALITY if evaluation.passed else FAILED_RUN_QUALITY
    return evaluation.reference_metrics.get("correctness_probability")


def _scored_answer_quality(run: StrategyRun, rule: ScoringRule) -> float | None:
    """None for a failed run too: it gave no answer, so it is neither right nor wrong."""
    return quality_of(run, rule) if run.status == RunStatus.DONE else None


def is_right_answer(run: StrategyRun, rule: ScoringRule) -> bool:
    quality = _scored_answer_quality(run, rule)
    return quality is not None and quality >= CORRECTNESS_THRESHOLD


def is_wrong_answer(run: StrategyRun, rule: ScoringRule) -> bool:
    quality = _scored_answer_quality(run, rule)
    return quality is not None and quality < CORRECTNESS_THRESHOLD
