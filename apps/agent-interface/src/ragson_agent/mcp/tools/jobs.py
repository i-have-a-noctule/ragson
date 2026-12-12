from typing import Annotated, Final

from fastmcp import Context, FastMCP
from pydantic import Field

from ragson_agent.mcp.annotations import READ_ONLY
from ragson_agent.mcp.errors import MissingArgumentError
from ragson_agent.mcp.index_references import (
    IndexBuildReference,
    index_build_job_id,
    index_build_reference_of,
)
from ragson_agent.mcp.payloads import items_of, segment
from ragson_agent.mcp.schemas.common import ProgressView
from ragson_agent.mcp.schemas.experiments import ReportProgressView
from ragson_agent.mcp.schemas.jobs import JobKind, JobReport
from ragson_agent.mcp.schemas.knowledge_bases import IndexRow
from ragson_agent.mcp.schemas.testsets import TestsetGenerationView
from ragson_agent.mcp.services import AgentServices, services_of
from ragson_agent.mcp.tool_errors import api_errors_to_tool_errors

INDEX_BUILDING = "building"
INDEX_READY = "ready"
JOB_COMPLETED = "completed"
JOB_FAILED = "failed"
INDEX_NOT_LISTED = "not_listed"
FINISHED_STATUSES: Final[dict[JobKind, frozenset[str]]] = {
    "index_build": frozenset({INDEX_READY, JOB_FAILED, INDEX_NOT_LISTED}),
    "testset_generation": frozenset({JOB_COMPLETED, JOB_FAILED}),
    "experiment": frozenset({JOB_COMPLETED, JOB_FAILED}),
}
EXPERIMENT_PROGRESS_STEP = "runs"

JobId = Annotated[
    str, Field(min_length=1, description="The job_id that the tool which started the job returned.")
]


async def get_job(
    kind: JobKind,
    job_id: JobId,
    ctx: Context,
    knowledge_base_id: Annotated[
        str | None, Field(description="Needed for an index build: its knowledge base.")
    ] = None,
) -> JobReport:
    """Read a long job: an index build, a testset generation, or an experiment (also while it
    is re-scored). Returns its status, its progress, the UI URL and the next step."""
    with api_errors_to_tool_errors():
        return await read_job(
            services_of(ctx), kind=kind, job_id=job_id, knowledge_base_id=knowledge_base_id
        )


async def read_job(
    services: AgentServices, *, kind: JobKind, job_id: str, knowledge_base_id: str | None
) -> JobReport:
    if kind == "testset_generation":
        return await _generation_report(services, job_id)
    if kind == "experiment":
        return await _experiment_report(services, job_id)
    if knowledge_base_id is None:
        raise MissingArgumentError(
            argument="knowledge_base_id", reason="an index build belongs to one knowledge base"
        )
    return await _index_build_report(services, knowledge_base_id, job_id)


def index_build_report(
    services: AgentServices, *, knowledge_base_id: str, index: IndexRow, status: str
) -> JobReport:
    job_id = index_build_job_id(
        IndexBuildReference(index.index_id, index.vector_store_connection_id)
    )
    next_steps = {
        INDEX_BUILDING: (
            "Call get_job with kind index_build, this job_id and knowledge_base_id until "
            "status is ready."
        ),
        INDEX_READY: (
            f"Ready. Use index_id {index.index_id!r} and vector_store_connection_id "
            f"{index.vector_store_connection_id!r} in a contender of create_experiment."
        ),
        JOB_FAILED: f"The build failed: {index.error}. Change the chunking and build again.",
    }
    return JobReport(
        kind="index_build",
        job_id=job_id,
        knowledge_base_id=knowledge_base_id,
        status=status,
        is_finished=status in FINISHED_STATUSES["index_build"],
        progress=index.progress,
        error=index.error,
        ui_url=services.urls.knowledge_base(knowledge_base_id, tab="indexes"),
        next_step=next_steps.get(
            status, "The server lists no such index: call get_knowledge_base for its indexes."
        ),
    )


async def _index_build_report(
    services: AgentServices, knowledge_base_id: str, job_id: str
) -> JobReport:
    reference = index_build_reference_of(job_id)
    rows = await services.api.get(
        f"/knowledge-bases/{segment(knowledge_base_id)}/indexes",
        params={"every_embedding_model": True},
    )
    matches = [
        index
        for index in (IndexRow.model_validate(row) for row in items_of(rows))
        if index.index_id == reference.index_id
        and index.vector_store_connection_id == reference.vector_store_connection_id
    ]
    building = next((index for index in matches if index.status == INDEX_BUILDING), None)
    index = building or (matches[0] if matches else None)
    if index is None:
        missing = IndexRow(
            index_id=reference.index_id,
            is_default=False,
            status=INDEX_NOT_LISTED,
            vector_store_connection_id=reference.vector_store_connection_id,
        )
        return index_build_report(
            services, knowledge_base_id=knowledge_base_id, index=missing, status=INDEX_NOT_LISTED
        )
    return index_build_report(
        services, knowledge_base_id=knowledge_base_id, index=index, status=index.status
    )


async def _generation_report(services: AgentServices, generation_id: str) -> JobReport:
    generation = TestsetGenerationView.model_validate(
        await services.api.get(f"/testsets/generations/{segment(generation_id)}")
    )
    next_steps = {
        JOB_COMPLETED: (
            "Use testset_id in create_experiment, and give the user ui_url. Read its cases "
            "with get_testset."
        ),
        JOB_FAILED: f"The generation failed: {generation.error}.",
    }
    completed_testset_url = (
        services.urls.testset(generation.testset_id) if generation.testset_id else None
    )
    return JobReport(
        kind="testset_generation",
        job_id=generation.generation_id,
        knowledge_base_id=generation.knowledge_base_id,
        status=generation.status,
        is_finished=generation.status in FINISHED_STATUSES["testset_generation"],
        progress=generation.progress,
        error=generation.error,
        testset_id=generation.testset_id,
        ui_url=completed_testset_url or services.urls.testset_generation(generation.generation_id),
        next_step=next_steps.get(
            generation.status,
            "Call get_job with kind testset_generation again until status is completed.",
        ),
    )


async def _experiment_report(services: AgentServices, experiment_id: str) -> JobReport:
    report = ReportProgressView.model_validate(
        await services.api.get(f"/experiments/{segment(experiment_id)}/report")
    )
    is_finished = report.status in FINISHED_STATUSES["experiment"]
    next_steps = {
        JOB_COMPLETED: "Finished. Call get_experiment for the verdict, and give the user ui_url.",
        JOB_FAILED: "The experiment failed. Call get_experiment for its runs and errors.",
    }
    return JobReport(
        kind="experiment",
        job_id=experiment_id,
        status=report.status,
        is_finished=is_finished,
        progress=ProgressView(
            step=EXPERIMENT_PROGRESS_STEP,
            done=report.progress.finished_runs,
            total=report.progress.total_runs,
        ),
        ui_url=services.urls.experiment(
            experiment_id, view="overview" if is_finished else "questions"
        ),
        next_step=next_steps.get(
            report.status,
            "Call get_job with kind experiment again until it finishes. The user can follow "
            "it at ui_url.",
        ),
    )


def register_job_tools(mcp: FastMCP) -> None:
    mcp.tool(get_job, annotations=READ_ONLY)
