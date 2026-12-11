from typing import Annotated

from fastmcp import Context, FastMCP
from pydantic import Field, JsonValue

from ragson_agent.mcp.annotations import CHANGES, CREATES, READ_ONLY
from ragson_agent.mcp.audit_views import run_audit_view
from ragson_agent.mcp.errors import UnknownCaseError, UnknownContenderError
from ragson_agent.mcp.experiment_requests import experiment_request_body
from ragson_agent.mcp.experiment_views import (
    case_detail,
    case_page,
    case_rows,
    contender_id_of,
    contender_labels,
)
from ragson_agent.mcp.parameter_sweep import sweep_contenders
from ragson_agent.mcp.payloads import items_of, segment
from ragson_agent.mcp.schemas.audit import RunAuditApi, RunAuditView
from ragson_agent.mcp.schemas.common import ApiPayload, ProviderSelection
from ragson_agent.mcp.schemas.experiments import (
    MAXIMUM_CONTENDERS,
    CaseDetail,
    CaseFilter,
    CaseOrder,
    CasePage,
    ContenderInput,
    ExperimentInput,
    ExperimentListing,
    ExperimentPayload,
    ExperimentStarted,
    ExperimentState,
    ExperimentSubmissionView,
    ExperimentSummaryView,
    ReportProgressView,
    TieBreak,
)
from ragson_agent.mcp.services import AgentServices, services_of
from ragson_agent.mcp.tool_errors import api_errors_to_tool_errors

CASE_PAGE_SIZE = 20
MAXIMUM_CASE_PAGE_SIZE = 100
MINIMUM_SWEEP_VALUES = 2
# The server maximum: the knowledge base filter runs here, after the page is read.
LISTED_EXPERIMENTS = 200
ACTIVE_STATUSES = frozenset({"pending", "running"})

ExperimentId = Annotated[str, Field(min_length=1, description="An experiment id.")]


async def get_experiment_defaults(ctx: Context) -> ApiPayload:
    """Read the parallel-run defaults and the default model of each role before an experiment."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        execution = await services.api.get("/experiments/execution-defaults")
        role_defaults = await services.api.get("/providers/defaults")
    return ApiPayload(result={"execution": execution, "role_defaults": role_defaults})


async def create_experiment(experiment: ExperimentInput, ctx: Context) -> ExperimentStarted:
    """Start a tournament of 1-12 contenders on one testset. Returns at once.

    Each contender is an architecture with its own index, changed parameters, query
    enrichment and models. Poll get_experiment with the returned id. Give the user
    results_url: the UI is the best place to read the results.
    """
    return await _start_experiment(services_of(ctx), experiment)


async def create_parameter_sweep(
    name: Annotated[str, Field(min_length=1)],
    knowledge_base_id: Annotated[str, Field(min_length=1)],
    testset_id: Annotated[str, Field(min_length=1)],
    baseline: ContenderInput,
    parameter: Annotated[
        str,
        Field(
            min_length=1,
            description=(
                "A parameter of the baseline strategy (top_k), or "
                "query_enrichment.<technique>.<setting>."
            ),
        ),
    ],
    sweep_values: Annotated[
        list[JsonValue], Field(min_length=MINIMUM_SWEEP_VALUES, max_length=MAXIMUM_CONTENDERS)
    ],
    ctx: Context,
    judge_model: ProviderSelection | None = None,
) -> ExperimentStarted:
    """Start an experiment that changes exactly one parameter of one baseline contender.

    One contender per value, so the effect of that parameter is isolated.
    """
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        contenders = sweep_contenders(baseline, parameter, sweep_values)
    experiment = ExperimentInput(
        name=name,
        knowledge_base_id=knowledge_base_id,
        testset_id=testset_id,
        contenders=contenders,
        judge_model=judge_model,
    )
    return await _start_experiment(services, experiment)


async def list_experiments(ctx: Context, knowledge_base_id: str | None = None) -> ExperimentListing:
    """List the saved experiments, newest first, optionally for one knowledge base."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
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


async def get_experiment(
    experiment_id: ExperimentId, ctx: Context, tie_break: TieBreak = "latency"
) -> ExperimentState:
    """Status, progress and, when finished, the verdict, standings, win rates and price of
    quality of an experiment."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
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
        next_step="Call get_experiment again until status is completed." if is_active else None,
    )


async def list_experiment_cases(
    experiment_id: ExperimentId,
    ctx: Context,
    case_filter: CaseFilter = CaseFilter.ALL,
    order: CaseOrder = CaseOrder.TESTSET,
    offset: Annotated[int, Field(ge=0)] = 0,
    limit: Annotated[int, Field(ge=1, le=MAXIMUM_CASE_PAGE_SIZE)] = CASE_PAGE_SIZE,
) -> CasePage:
    """Page the questions of an experiment with each contender's verdict and quality.

    The filters match the Questions tab: disagree, baseline_not_right, nobody_right.
    """
    services = services_of(ctx)
    experiment = await _experiment_payload(services, experiment_id)
    rows = case_rows(experiment, case_filter=case_filter, order=order)
    return case_page(
        rows,
        offset=offset,
        limit=limit,
        questions_url=services.urls.experiment(experiment_id, view="questions"),
    )


async def get_experiment_case(
    experiment_id: ExperimentId,
    case_id: Annotated[str, Field(min_length=1)],
    ctx: Context,
) -> CaseDetail:
    """Read one question of an experiment: every contender's answer, judge scores, passages
    (cut to 1,500 characters) and stage latency."""
    services = services_of(ctx)
    experiment = await _experiment_payload(services, experiment_id)
    detail = case_detail(
        experiment,
        case_id,
        ui_url=services.urls.experiment(experiment_id, view="questions", question=case_id),
    )
    if detail is None:
        with api_errors_to_tool_errors():
            raise UnknownCaseError(experiment_id=experiment_id, case_id=case_id)
    return detail


async def get_run_audit(
    experiment_id: ExperimentId,
    case_id: Annotated[str, Field(min_length=1)],
    contender: Annotated[str, Field(min_length=1, description="A contender name or id.")],
    ctx: Context,
) -> RunAuditView:
    """Show each pipeline stage of one answer: the search queries, the candidates with their
    ranks and scores, what each step dropped and why, the prompt sent to the answer model and
    the answer. Use it after get_experiment_case to find the stage where a contender lost the
    right passage."""
    services = services_of(ctx)
    experiment = await _experiment_payload(services, experiment_id)
    contender_id = contender_id_of(experiment, contender)
    if contender_id is None:
        with api_errors_to_tool_errors():
            raise UnknownContenderError(
                experiment_id=experiment_id,
                contender=contender,
                contender_names=[
                    label.name or label.contender_id for label in experiment.contenders
                ],
            )
    with api_errors_to_tool_errors():
        audit = RunAuditApi.model_validate(
            await services.api.get(
                f"/experiments/{segment(experiment_id)}/cases/{segment(case_id)}"
                f"/runs/{segment(contender_id)}/audit"
            )
        )
    return run_audit_view(
        experiment_id,
        audit,
        ui_url=services.urls.run_audit(experiment_id, case_id, contender_id),
    )


async def get_duel(
    experiment_id: ExperimentId,
    first_contender_id: Annotated[str, Field(min_length=1)],
    second_contender_id: Annotated[str, Field(min_length=1)],
    ctx: Context,
    tie_break: TieBreak = "latency",
) -> ApiPayload:
    """The cases of one pairing: who won each case, and whether the answer or the tie-break
    decided it."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        duel = await services.api.get(
            f"/experiments/{segment(experiment_id)}/duel",
            params={
                "first_contender_id": first_contender_id,
                "second_contender_id": second_contender_id,
                "tie_break": tie_break,
            },
        )
    return ApiPayload(
        result=duel,
        ui_url=services.urls.experiment(
            experiment_id, view="overview", duel=(first_contender_id, second_contender_id)
        ),
    )


async def compare_experiments(
    experiment_id: ExperimentId,
    baseline_experiment_id: ExperimentId,
    ctx: Context,
) -> ApiPayload:
    """Compare the scorecards of an experiment with an earlier one on the same knowledge base."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        comparison = await services.api.get(
            f"/experiments/{segment(experiment_id)}/comparison",
            params={"baseline_experiment_id": baseline_experiment_id},
        )
    return ApiPayload(result=comparison)


async def rescore_experiment(experiment_id: ExperimentId, ctx: Context) -> ApiPayload:
    """Evaluate the stored answers again with the current judge and metrics. Returns at once."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        submission = await services.api.post(f"/experiments/{segment(experiment_id)}/rescore")
    return ApiPayload(
        result=submission,
        ui_url=services.urls.experiment(experiment_id, view="overview"),
        next_step="Call get_experiment until status is completed.",
    )


async def _start_experiment(
    services: AgentServices, experiment: ExperimentInput
) -> ExperimentStarted:
    with api_errors_to_tool_errors():
        submission = ExperimentSubmissionView.model_validate(
            await services.api.post("/experiments", json=experiment_request_body(experiment))
        )
        report = ReportProgressView.model_validate(
            await services.api.get(f"/experiments/{segment(submission.experiment_id)}/report")
        )
    experiment_id = submission.experiment_id
    return ExperimentStarted(
        experiment_id=experiment_id,
        status=submission.status,
        run_count=report.progress.total_runs,
        tracking_url=services.urls.experiment(experiment_id, view="questions"),
        results_url=services.urls.experiment(experiment_id, view="overview"),
        next_step="Call get_experiment until status is completed or failed.",
    )


async def _experiment_payload(services: AgentServices, experiment_id: str) -> ExperimentPayload:
    with api_errors_to_tool_errors():
        return ExperimentPayload.model_validate(
            await services.api.get(f"/experiments/{segment(experiment_id)}")
        )


def register_experiment_tools(mcp: FastMCP) -> None:
    mcp.tool(get_experiment_defaults, annotations=READ_ONLY)
    mcp.tool(create_experiment, annotations=CREATES)
    mcp.tool(create_parameter_sweep, annotations=CREATES)
    mcp.tool(list_experiments, annotations=READ_ONLY)
    mcp.tool(get_experiment, annotations=READ_ONLY)
    mcp.tool(list_experiment_cases, annotations=READ_ONLY)
    mcp.tool(get_experiment_case, annotations=READ_ONLY)
    mcp.tool(get_run_audit, annotations=READ_ONLY)
    mcp.tool(get_duel, annotations=READ_ONLY)
    mcp.tool(compare_experiments, annotations=READ_ONLY)
    mcp.tool(rescore_experiment, annotations=CHANGES)
