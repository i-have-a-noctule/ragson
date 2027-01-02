from typing import Final

from ragson_cli.mcp.errors import MissingArgumentError
from ragson_cli.mcp.index_references import (
    IndexBuildReference,
    IndexReference,
    index_build_job_id,
    index_build_reference_of,
    index_delete_id,
)
from ragson_cli.mcp.payloads import items_of, segment
from ragson_cli.mcp.schemas.common import ProgressView
from ragson_cli.mcp.schemas.entity_graphs import EntityGraphDetail, GraphIndex
from ragson_cli.mcp.schemas.experiments import ReportProgressView
from ragson_cli.mcp.schemas.jobs import JobKind, JobReport
from ragson_cli.mcp.schemas.knowledge_bases import IndexRow
from ragson_cli.mcp.schemas.testsets import TestsetGenerationView
from ragson_cli.mcp.services import AgentServices

INDEX_BUILDING = "building"
INDEX_READY = "ready"
JOB_COMPLETED = "completed"
JOB_FAILED = "failed"
JOB_CANCELLED = "cancelled"
INDEX_NOT_LISTED = "not_listed"
GRAPH_OUT_OF_DATE = "out_of_date"
GRAPH_EXTRACTING = "extracting"
FINISHED_STATUSES: Final[dict[JobKind, frozenset[str]]] = {
    "index_build": frozenset({INDEX_READY, JOB_FAILED, INDEX_NOT_LISTED}),
    "entity_graph_build": frozenset({INDEX_READY, JOB_FAILED, GRAPH_OUT_OF_DATE, GRAPH_EXTRACTING}),
    "testset_generation": frozenset({JOB_COMPLETED, JOB_FAILED}),
    "experiment": frozenset({JOB_COMPLETED, JOB_FAILED, JOB_CANCELLED}),
}
EXPERIMENT_PROGRESS_STEP = "runs"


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
            "Call get_knowledge_base with this knowledge_base_id until the status of this "
            "index is ready."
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
    index = building or next(iter(matches), None) or _unlisted_index(reference)
    return index_build_report(
        services, knowledge_base_id=knowledge_base_id, index=index, status=index.status
    )


def entity_graph_path(index: GraphIndex) -> str:
    return (
        f"/knowledge-bases/{segment(index.knowledge_base_id)}"
        f"/indexes/{segment(index.index_id)}/entity-graph"
    )


def entity_graph_parameters(index: GraphIndex) -> dict[str, str]:
    return {
        "embedding_model": index.embedding_model,
        "vector_store_connection_id": index.vector_store_connection_id,
    }


async def read_entity_graph_job(services: AgentServices, index: GraphIndex) -> JobReport:
    detail = EntityGraphDetail.model_validate(
        await services.api.get(entity_graph_path(index), params=entity_graph_parameters(index))
    )
    return entity_graph_report(services, index, detail)


def entity_graph_report(
    services: AgentServices, index: GraphIndex, detail: EntityGraphDetail
) -> JobReport:
    next_steps = {
        INDEX_BUILDING: (
            "Call get_knowledge_base with this knowledge_base_id until entity_graph.status of "
            "this index is ready. The user can follow it at ui_url."
        ),
        INDEX_READY: (
            f"Ready: {detail.entities} names and {detail.facts} facts are embedded. A contender "
            "on this index can now use the entity_graph strategy."
        ),
        JOB_FAILED: f"The build failed: {detail.error}. The saved facts stay: build it again.",
    }
    return JobReport(
        kind="entity_graph_build",
        job_id=index_delete_id(
            IndexReference(index.index_id, index.embedding_model, index.vector_store_connection_id)
        ),
        knowledge_base_id=index.knowledge_base_id,
        status=detail.status,
        is_finished=detail.status in FINISHED_STATUSES["entity_graph_build"],
        progress=detail.progress,
        error=detail.error,
        ui_url=services.urls.entity_graph(
            index.knowledge_base_id,
            index_id=index.index_id,
            embedding_model=index.embedding_model,
            vector_store_connection_id=index.vector_store_connection_id,
        ),
        next_step=next_steps.get(
            detail.status, "The graph does not match the index. Call build_entity_graph again."
        ),
    )


def _unlisted_index(reference: IndexBuildReference) -> IndexRow:
    return IndexRow(
        index_id=reference.index_id,
        is_default=False,
        status=INDEX_NOT_LISTED,
        vector_store_connection_id=reference.vector_store_connection_id,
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
            "Call get_testset with generation_id set to this job_id until status is completed.",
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
        JOB_CANCELLED: (
            "It stopped before every answer was there. Open ui_url for the cause: the user can "
            "resume the missing answers there, or rescore_experiment scores the finished ones."
        ),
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
            "Call get_experiment with this experiment_id until it finishes. The user can "
            "follow it at ui_url.",
        ),
    )
