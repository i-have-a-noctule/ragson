from functools import partial
from typing import Annotated

from fastmcp import Context, FastMCP
from pydantic import Field, JsonValue

from ragson_cli.mcp.annotations import CREATES, READ_ONLY
from ragson_cli.mcp.job_reports import index_build_report, read_job
from ragson_cli.mcp.job_waiting import LONG_JOB_TASK, finished_in_task
from ragson_cli.mcp.payloads import segment
from ragson_cli.mcp.schemas.common import ApiPayload, ProviderSelection
from ragson_cli.mcp.schemas.jobs import JobReport
from ragson_cli.mcp.schemas.knowledge_bases import DEFAULT_INDEX_ID, IndexBuildView, IndexRow
from ragson_cli.mcp.services import services_of
from ragson_cli.mcp.tool_activity import reports_task_failure
from ragson_cli.mcp.tool_errors import api_errors_to_tool_errors

PREVIEW_DOCUMENTS_PER_PAGE = 3
MAXIMUM_PREVIEW_DOCUMENTS_PER_PAGE = 10

KnowledgeBaseId = Annotated[str, Field(min_length=1, description="The knowledge base id.")]
VectorStoreConnectionId = Annotated[
    str | None,
    Field(
        description=(
            "A vector store connection id from get_knowledge_base or get_status. Leave it out "
            "for the default vector store."
        )
    ),
]
Chunking = Annotated[
    dict[str, JsonValue],
    Field(
        description=(
            "A chunking config from the index_options catalog of get_status, with its "
            '"chunker" key, for example {"chunker": "recursive", "chunk_size": 1000, '
            '"chunk_overlap": 200}.'
        )
    ),
]
IndexOptions = Annotated[
    dict[str, JsonValue] | None,
    Field(
        description=(
            "The options of the index that are not at their default: parser, parser_model, "
            'embedding_dimensions and quantization, for example {"embedding_dimensions": 512}. '
            "The index_options catalog of get_status lists the choices that work."
        )
    ),
]


async def preview_chunking(
    knowledge_base_id: KnowledgeBaseId,
    chunking: Chunking,
    ctx: Context,
    page: Annotated[int, Field(ge=1)] = 1,
    documents_per_page: Annotated[
        int, Field(ge=1, le=MAXIMUM_PREVIEW_DOCUMENTS_PER_PAGE)
    ] = PREVIEW_DOCUMENTS_PER_PAGE,
) -> ApiPayload:
    """Show the chunks a chunking config makes on a few documents, before you build an index."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        preview = await services.api.post(
            f"/knowledge-bases/{segment(knowledge_base_id)}/chunking-preview",
            json={"chunking": chunking, "page": page, "documents_per_page": documents_per_page},
        )
    return ApiPayload(result=preview)


async def build_index(
    knowledge_base_id: KnowledgeBaseId,
    chunking: Chunking,
    ctx: Context,
    *,
    options: IndexOptions = None,
    replace_default: bool = False,
    embedding: ProviderSelection | None = None,
    vector_store_connection_id: VectorStoreConnectionId = None,
) -> JobReport:
    """Build an index of a published knowledge base. Runs as an MCP task when the client asks
    for one, and returns the finished build; otherwise returns the job at once.

    Read a job with get_knowledge_base until the index is ready. A contender searches one
    index with the embedding model it was built with, in the vector store it was built in.
    Leave embedding out to use the default embedding model. Build the same chunking in two
    vector stores to compare the stores, or change one value of options to compare that option;
    replace_default works only in the default vector store.
    The first index of a knowledge base always becomes its default index.
    """
    services = services_of(ctx)
    body: dict[str, JsonValue] = {"chunking": chunking, "replace_default": replace_default}
    if options is not None:
        body["options"] = options
    if embedding is not None:
        body["embedding"] = embedding.model_dump()
    if vector_store_connection_id is not None:
        body["vector_store_connection_id"] = vector_store_connection_id
    with api_errors_to_tool_errors():
        submission = IndexBuildView.model_validate(
            await services.api.post(
                f"/knowledge-bases/{segment(knowledge_base_id)}/indexes", json=body
            )
        )
    started = index_build_report(
        services,
        knowledge_base_id=knowledge_base_id,
        index=IndexRow(
            index_id=submission.index_id,
            is_default=submission.index_id == DEFAULT_INDEX_ID,
            status=submission.status,
            vector_store_connection_id=submission.vector_store_connection_id,
        ),
        status=submission.status,
    )
    with api_errors_to_tool_errors():
        return await finished_in_task(
            ctx,
            started,
            partial(
                read_job,
                services,
                kind="index_build",
                job_id=started.job_id,
                knowledge_base_id=knowledge_base_id,
            ),
            poll_interval_seconds=services.settings.job_poll_seconds,
        )


def register_index_tools(mcp: FastMCP) -> None:
    mcp.tool(preview_chunking, annotations=READ_ONLY)
    mcp.tool(reports_task_failure(build_index), annotations=CREATES, task=LONG_JOB_TASK)
