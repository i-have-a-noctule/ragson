from functools import partial
from typing import Annotated

from fastmcp import Context, FastMCP
from pydantic import Field

from ragson_cli.mcp.annotations import CHANGES, CREATES, READ_ONLY
from ragson_cli.mcp.audit_views import run_audit_view
from ragson_cli.mcp.errors import (
    ConflictingArgumentsError,
    MissingArgumentError,
    UnknownCaseError,
    UnknownContenderError,
)
from ragson_cli.mcp.evaluator_choices import evaluator_choices
from ragson_cli.mcp.experiment_requests import experiment_request_body
from ragson_cli.mcp.experiment_views import (
    case_detail,
    case_page,
    case_rows,
    contender_id_of,
    contender_labels,
)
from ragson_cli.mcp.job_reports import read_job
from ragson_cli.mcp.job_waiting import LONG_JOB_TASK, finished_in_task
from ragson_cli.mcp.parameter_sweep import swept_experiment
from ragson_cli.mcp.payloads import items_of, segment
from ragson_cli.mcp.schemas.audit import RunAuditApi, RunAuditView
from ragson_cli.mcp.schemas.common import ApiPayload
from ragson_cli.mcp.schemas.evaluators import MAXIMUM_EXPERIMENT_EVALUATORS
from ragson_cli.mcp.schemas.experiments import (
    CaseDetail,
    CaseFilter,
    CaseOrder,
    CasePage,
    ExperimentInput,
    ExperimentListing,
    ExperimentPayload,
    ExperimentState,
    ExperimentSubmissionView,
    ExperimentSummaryView,
    SweepInput,
    TieBreak,
)
from ragson_cli.mcp.schemas.jobs import JobReport
from ragson_cli.mcp.services import AgentServices, services_of
from ragson_cli.mcp.tool_activity import reports_task_failure
from ragson_cli.mcp.tool_errors import api_errors_to_tool_errors

CASE_PAGE_SIZE = 20
MAXIMUM_CASE_PAGE_SIZE = 100
# The server maximum: the knowledge base filter runs here, after the page is read.
LISTED_EXPERIMENTS = 200
ACTIVE_STATUSES = frozenset({"pending", "running"})

ExperimentId = Annotated[str, Field(min_length=1, description="An experiment id.")]
EvaluatorIds = Annotated[
    list[str] | None,
    Field(
        max_length=MAXIMUM_EXPERIMENT_EVALUATORS,
        description=(
            "Custom evaluators from the evaluators catalog of get_status that score every "
            "answer, one decision call each per answer."
        ),
    ),
]


async def create_experiment(
    experiment: ExperimentInput,
    ctx: Context,
    sweep: Annotated[
        SweepInput | None,
        Field(
            description=(
                "Change exactly one parameter of one baseline contender: give one contender in "
                "experiment.contenders, and get one contender per value, so the effect of that "
                "parameter is isolated."
            )
        ),
    ] = None,
    evaluator_ids: EvaluatorIds = None,
) -> JobReport:
    """Start a tournament of 1-12 contenders on one testset. It spends money: tell the user
    the number of answers (contenders times cases) and of evaluator calls first.

    Each contender is an architecture with its own index, changed parameters, query
    enrichment and models. Runs as an MCP task when the client asks for one, and returns the
    finished experiment; otherwise returns the job at once: read it with get_experiment.
    Give the user ui_url: the UI is the best place to read the results.
    """
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        planned = experiment if sweep is None else swept_experiment(experiment, sweep)
        evaluators = await evaluator_choices(services.api, evaluator_ids or [])
        submission = ExperimentSubmissionView.model_validate(
            await services.api.post(
                "/experiments", json=experiment_request_body(planned, evaluators)
            )
        )
        return await _experiment_job(ctx, services, submission.experiment_id)


async def get_experiment(
    ctx: Context,
    experiment_id: Annotated[
        str | None, Field(description="Leave it out to list the experiments, newest first.")
    ] = None,
    knowledge_base_id: Annotated[
        str | None, Field(description="Without experiment_id, list only this one's experiments.")
    ] = None,
    tie_break: TieBreak = "latency",
    *,
    case_filter: Annotated[
        CaseFilter | None,
        Field(description="Set it (all for every question) to page the questions."),
    ] = None,
    order: CaseOrder = CaseOrder.TESTSET,
    offset: Annotated[int, Field(ge=0)] = 0,
    limit: Annotated[int, Field(ge=1, le=MAXIMUM_CASE_PAGE_SIZE)] = CASE_PAGE_SIZE,
    case_id: Annotated[str | None, Field(description="Read one question.")] = None,
    contender: Annotated[
        str | None,
        Field(description="A contender name or id: with case_id, the audit of its answer."),
    ] = None,
    with_experiment_id: Annotated[
        str | None,
        Field(
            description="An earlier experiment on the same knowledge base, read as the baseline "
            "of a comparison of two experiments."
        ),
    ] = None,
    duel: Annotated[
        list[str] | None,
        Field(
            min_length=2,
            max_length=2,
            description="Two contender ids of this experiment: the cases of that pairing.",
        ),
    ] = None,
) -> ExperimentListing | ExperimentState | CasePage | CaseDetail | RunAuditView | ApiPayload:
    """List the saved experiments, or read one experiment in one of these views.

    experiment_id alone: status, progress and, when finished, the verdict, standings, win rates
    and price of quality. Call it again until a running experiment finishes.
    case_filter: a page of questions with each contender's verdict and quality; the filters
    match the Questions tab (disagree, baseline_not_right, nobody_right).
    case_id: every contender's answer, judge scores, passages (cut to 1,500 characters) and
    stage latency. Add contender for each pipeline stage of that answer (the search queries,
    the ranked candidates, what each step dropped and why, the prompt and the answer), to find
    the stage where a contender lost the right passage.
    with_experiment_id: the scorecards of both experiments side by side.
    duel: the cases of two contenders, who won each case, and whether the answer or the
    tie-break decided it.
    """
    services = services_of(ctx)
    views = [
        name
        for name, value in (
            ("case_filter", case_filter),
            ("case_id", case_id),
            ("with_experiment_id", with_experiment_id),
            ("duel", duel),
        )
        if value is not None
    ]
    with api_errors_to_tool_errors():
        if experiment_id is None:
            if views or contender is not None:
                raise MissingArgumentError(
                    argument="experiment_id", reason="these views read one experiment"
                )
            return await _experiment_listing(services, knowledge_base_id)
        if len(views) > 1:
            raise ConflictingArgumentsError(arguments=views, reason="choose one view per call")
        if contender is not None and case_id is None:
            raise MissingArgumentError(
                argument="case_id", reason="an audit reads one answer of one question"
            )
        if with_experiment_id is not None:
            return await _two_experiments(services, experiment_id, with_experiment_id)
        if duel is not None:
            return await _duel(services, experiment_id, duel, tie_break)
        if case_filter is not None:
            experiment = await _experiment_payload(services, experiment_id)
            rows = case_rows(experiment, case_filter=case_filter, order=order)
            return case_page(
                rows,
                offset=offset,
                limit=limit,
                questions_url=services.urls.experiment(experiment_id, view="questions"),
            )
        if case_id is not None:
            experiment = await _experiment_payload(services, experiment_id)
            return await _case(services, experiment, case_id, contender)
        return await _experiment_state(services, experiment_id, tie_break)


async def _experiment_state(
    services: AgentServices, experiment_id: str, tie_break: TieBreak
) -> ExperimentState:
    report = await services.api.get(
        f"/experiments/{segment(experiment_id)}/report", params={"tie_break": tie_break}
    )
    experiment = await _experiment_payload(services, experiment_id)
    is_active = experiment.status in ACTIVE_STATUSES
    return ExperimentState(
        experiment_id=experiment_id,
        name=experiment.name,
        status=experiment.status,
        contenders=contender_labels(experiment),
        report=report,
        tracking_url=services.urls.experiment(experiment_id, view="questions"),
        results_url=services.urls.experiment(experiment_id, view="overview"),
        next_step=(
            "Call get_experiment with this experiment_id again until it finishes."
            if is_active
            else None
        ),
    )


async def _experiment_listing(
    services: AgentServices, knowledge_base_id: str | None
) -> ExperimentListing:
    summaries = await services.api.get("/experiments", params={"limit": LISTED_EXPERIMENTS})
    experiments = [
        summary
        for summary in (ExperimentSummaryView.model_validate(row) for row in items_of(summaries))
        if knowledge_base_id is None or summary.knowledge_base_id == knowledge_base_id
    ]
    return ExperimentListing(
        experiments=experiments,
        urls={
            summary.experiment_id: services.urls.experiment(summary.experiment_id)
            for summary in experiments
        },
        experiments_url=services.urls.experiments(knowledge_base_id=knowledge_base_id),
    )


async def _case(
    services: AgentServices, experiment: ExperimentPayload, case_id: str, contender: str | None
) -> CaseDetail | RunAuditView:
    experiment_id = experiment.experiment_id
    if contender is not None:
        return await _run_audit(services, experiment, case_id, contender)
    detail = case_detail(
        experiment,
        case_id,
        ui_url=services.urls.experiment(experiment_id, view="questions", question=case_id),
    )
    if detail is None:
        raise UnknownCaseError(experiment_id=experiment_id, case_id=case_id)
    return detail


async def _run_audit(
    services: AgentServices, experiment: ExperimentPayload, case_id: str, contender: str
) -> RunAuditView:
    experiment_id = experiment.experiment_id
    contender_id = contender_id_of(experiment, contender)
    if contender_id is None:
        raise UnknownContenderError(
            experiment_id=experiment_id,
            contender=contender,
            contender_names=[label.name or label.contender_id for label in experiment.contenders],
        )
    audit = RunAuditApi.model_validate(
        await services.api.get(
            f"/experiments/{segment(experiment_id)}/cases/{segment(case_id)}"
            f"/runs/{segment(contender_id)}/audit"
        )
    )
    return run_audit_view(
        experiment_id, audit, ui_url=services.urls.run_audit(experiment_id, case_id, contender_id)
    )


async def _two_experiments(
    services: AgentServices, experiment_id: str, with_experiment_id: str
) -> ApiPayload:
    comparison = await services.api.get(
        f"/experiments/{segment(experiment_id)}/comparison",
        params={"baseline_experiment_id": with_experiment_id},
    )
    return ApiPayload(result=comparison)


async def _duel(
    services: AgentServices, experiment_id: str, duel: list[str], tie_break: TieBreak
) -> ApiPayload:
    first_contender_id, second_contender_id = duel
    pairing = await services.api.get(
        f"/experiments/{segment(experiment_id)}/duel",
        params={
            "first_contender_id": first_contender_id,
            "second_contender_id": second_contender_id,
            "tie_break": tie_break,
        },
    )
    return ApiPayload(
        result=pairing,
        ui_url=services.urls.experiment(
            experiment_id, view="overview", duel=(first_contender_id, second_contender_id)
        ),
    )


async def rescore_experiment(
    experiment_id: ExperimentId,
    ctx: Context,
    evaluator_ids: Annotated[
        list[str] | None,
        Field(
            max_length=MAXIMUM_EXPERIMENT_EVALUATORS,
            description=(
                "Leave it out to keep the evaluators of the experiment; a list, even empty, "
                "replaces them."
            ),
        ),
    ] = None,
) -> JobReport:
    """Evaluate the stored answers again with the current judge, metrics and evaluators. It
    spends money.

    Runs as an MCP task when the client asks for one; otherwise returns the job at once: read
    it with get_experiment.
    """
    services = services_of(ctx)
    path = f"/experiments/{segment(experiment_id)}/rescore"
    with api_errors_to_tool_errors():
        if evaluator_ids is None:
            await services.api.post(path)
        else:
            evaluators = await evaluator_choices(services.api, evaluator_ids)
            await services.api.post(
                path, json={"evaluators": [evaluator.model_dump() for evaluator in evaluators]}
            )
        return await _experiment_job(ctx, services, experiment_id)


async def cancel_experiment(experiment_id: ExperimentId, ctx: Context) -> JobReport:
    """Stop a running experiment or a running re-score. Ask the user first.

    The finished answers stay and can be re-scored; the unfinished runs stop. A cancelled
    re-score keeps the previous scores.
    """
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        await services.api.post(f"/experiments/{segment(experiment_id)}/cancel")
        return await read_job(
            services, kind="experiment", job_id=experiment_id, knowledge_base_id=None
        )


async def _experiment_job(ctx: Context, services: AgentServices, experiment_id: str) -> JobReport:
    read_experiment = partial(
        read_job, services, kind="experiment", job_id=experiment_id, knowledge_base_id=None
    )
    return await finished_in_task(
        ctx,
        await read_experiment(),
        read_experiment,
        poll_interval_seconds=services.settings.job_poll_seconds,
    )


async def _experiment_payload(services: AgentServices, experiment_id: str) -> ExperimentPayload:
    return ExperimentPayload.model_validate(
        await services.api.get(f"/experiments/{segment(experiment_id)}")
    )


def register_experiment_tools(mcp: FastMCP) -> None:
    mcp.tool(reports_task_failure(create_experiment), annotations=CREATES, task=LONG_JOB_TASK)
    mcp.tool(get_experiment, annotations=READ_ONLY)
    mcp.tool(reports_task_failure(rescore_experiment), annotations=CHANGES, task=LONG_JOB_TASK)
    mcp.tool(cancel_experiment, annotations=CHANGES)
