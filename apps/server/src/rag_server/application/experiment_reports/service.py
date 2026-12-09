from rag_server.application.experiment_reports.errors import SelfDuelError, UnknownContenderError
from rag_server.application.experiment_reports.frontier import default_price_axis_of, frontier_of
from rag_server.application.experiment_reports.run_quality import is_finished, scoring_rule_of
from rag_server.application.experiment_reports.schemas import (
    DuelReport,
    ExperimentReport,
    PriceAxis,
    PriceFrontiers,
    RunProgress,
    TieBreak,
)
from rag_server.application.experiment_reports.tournament import (
    category_win_rates,
    closest_rivalry,
    duel,
    rivalries,
    rivalry_summary,
    share_decided_by_answer,
    standings,
)
from rag_server.application.experiment_reports.verdict import verdict_of
from rag_server.application.jobs.schemas import Experiment, RunStatus


def build_experiment_report(experiment: Experiment, *, tie_break: TieBreak) -> ExperimentReport:
    rule = scoring_rule_of(experiment)
    verdict = verdict_of(experiment, rule=rule)
    pairings = rivalries(experiment.contenders, experiment.cases, tie_break=tie_break, rule=rule)
    return ExperimentReport(
        experiment_id=experiment.experiment_id,
        status=experiment.status,
        started_at=experiment.started_at,
        scoring_rule=rule,
        tie_break=tie_break,
        progress=progress_of(experiment),
        verdict=verdict,
        standings=standings(
            experiment.contenders, experiment.cases, tie_break=tie_break, rule=rule
        ),
        rivalries=tuple(rivalry_summary(pairing) for pairing in pairings),
        closest_rivalry=closest_rivalry(pairings),
        share_decided_by_answer=share_decided_by_answer(pairings),
        category_win_rates=category_win_rates(
            experiment.contenders, experiment.cases, tie_break=tie_break, rule=rule
        ),
        frontiers=PriceFrontiers(
            cost=frontier_of(verdict, PriceAxis.COST),
            latency=frontier_of(verdict, PriceAxis.LATENCY),
        ),
        default_price_axis=default_price_axis_of(verdict),
    )


def build_duel_report(
    experiment: Experiment,
    *,
    first_contender_id: str,
    second_contender_id: str,
    tie_break: TieBreak,
) -> DuelReport:
    if first_contender_id == second_contender_id:
        raise SelfDuelError(contender_id=first_contender_id)
    contender_ids = {contender.contender_id for contender in experiment.contenders}
    for contender_id in (first_contender_id, second_contender_id):
        if contender_id not in contender_ids:
            raise UnknownContenderError(
                experiment_id=experiment.experiment_id, contender_id=contender_id
            )
    return duel(
        experiment.cases,
        first_contender_id,
        second_contender_id,
        tie_break=tie_break,
        rule=scoring_rule_of(experiment),
    )


def progress_of(experiment: Experiment) -> RunProgress:
    runs = [run for case_result in experiment.cases for run in case_result.runs]
    return RunProgress(
        total_runs=len(runs),
        finished_runs=sum(1 for run in runs if is_finished(run)),
        failed_runs=sum(1 for run in runs if run.status == RunStatus.FAILED),
    )
