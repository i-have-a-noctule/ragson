from ragson_server.application.experiment_reports.run_quality import quality_of, scoring_rule_of
from ragson_server.application.jobs.contenders import contender_name
from ragson_server.application.jobs.errors import UnknownExperimentRunError
from ragson_server.application.jobs.schemas import (
    Contender,
    EvaluationCaseResult,
    Experiment,
    RunAudit,
    StrategyRun,
)


def run_audit(experiment: Experiment, case_id: str, contender_id: str) -> RunAudit:
    case_result, contender, run = case_contender_and_run(experiment, case_id, contender_id)
    result = run.result
    return RunAudit(
        experiment_id=experiment.experiment_id,
        case_id=case_id,
        question=case_result.case.question,
        expected_answer=case_result.case.expected_answer,
        contender_id=contender_id,
        contender_name=contender_name(contender),
        strategy=contender.strategy,
        status=run.status,
        error=run.error,
        answer=result.answer if result is not None else None,
        correctness=quality_of(run, scoring_rule_of(experiment)),
        stages=result.audit if result is not None else (),
    )


def case_contender_and_run(
    experiment: Experiment, case_id: str, contender_id: str
) -> tuple[EvaluationCaseResult, Contender, StrategyRun]:
    case_result = next(
        (case_result for case_result in experiment.cases if case_result.case.case_id == case_id),
        None,
    )
    contender = next(
        (
            contender
            for contender in experiment.contenders
            if contender.contender_id == contender_id
        ),
        None,
    )
    run = (
        None
        if case_result is None
        else next((run for run in case_result.runs if run.contender_id == contender_id), None)
    )
    if case_result is None or contender is None or run is None:
        raise UnknownExperimentRunError(
            experiment_id=experiment.experiment_id, case_id=case_id, contender_id=contender_id
        )
    return case_result, contender, run


def without_stages(experiment: Experiment) -> Experiment:
    """The experiment as its screen reads it; each run's audit is served on its own endpoint."""
    return experiment.model_copy(
        update={
            "cases": [
                case_result.model_copy(
                    update={"runs": [_run_without_stages(run) for run in case_result.runs]}
                )
                for case_result in experiment.cases
            ]
        }
    )


def _run_without_stages(run: StrategyRun) -> StrategyRun:
    if run.result is None:
        return run
    result = run.result.model_copy(update={"audit": (), "trace": ()})
    return run.model_copy(update={"result": result})
