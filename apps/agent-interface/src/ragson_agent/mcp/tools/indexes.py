from typing import Annotated

from fastmcp import Context, FastMCP
from pydantic import Field, JsonValue

from ragson_agent.mcp.annotations import CHANGES, CREATES, DESTRUCTIVE, READ_ONLY
from ragson_agent.mcp.payloads import segment
from ragson_agent.mcp.schemas.common import ApiPayload, ProviderSelection
from ragson_agent.mcp.schemas.jobs import JobReport
from ragson_agent.mcp.schemas.knowledge_bases import IndexBuildView, IndexRow, IndexToDelete
from ragson_agent.mcp.services import services_of
from ragson_agent.mcp.tool_errors import api_errors_to_tool_errors
from ragson_agent.mcp.tools.jobs import index_build_report

PREVIEW_DOCUMENTS_PER_PAGE = 3
MAXIMUM_PREVIEW_DOCUMENTS_PER_PAGE = 10

KnowledgeBaseId = Annotated[str, Field(min_length=1, description="The knowledge base id.")]
IndexId = Annotated[str, Field(min_length=1, description="An index id from get_knowledge_base.")]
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
            'A chunking config from get_catalog (index_options), with its "chunker" key, for '
            'example {"chunker": "recursive", "chunk_size": 1000, "chunk_overlap": 200}.'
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
    replace_default: bool = False,
    embedding: ProviderSelection | None = None,
    vector_store_connection_id: VectorStoreConnectionId = None,
) -> JobReport:
    """Build an index of a published knowledge base. Returns the job at once.

    Read it with get_job (kind index_build) until status is ready. A contender searches one
    index with the embedding model it was built with, in the vector store it was built in.
    Leave embedding out to use the default embedding model. Build the same chunking in two
    vector stores to compare the stores; replace_default works only in the default vector store.
    """
    services = services_of(ctx)
    body: dict[str, JsonValue] = {"chunking": chunking, "replace_default": replace_default}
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
    return index_build_report(
        services,
        knowledge_base_id=knowledge_base_id,
        index=IndexRow(
            index_id=submission.index_id,
            is_default=False,
            status=submission.status,
            vector_store_connection_id=submission.vector_store_connection_id,
        ),
        status=submission.status,
    )


async def set_default_index(
    knowledge_base_id: KnowledgeBaseId,
    index_id: IndexId,
    ctx: Context,
    embedding: ProviderSelection | None = None,
) -> ApiPayload:
    """Make an index the default one of its knowledge base for its embedding model."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        await services.api.post(
            f"/knowledge-bases/{segment(knowledge_base_id)}/indexes/{segment(index_id)}/default",
            params=_embedding_params(embedding),
        )
    return ApiPayload(
        result={"default_index_id": index_id},
        ui_url=services.urls.knowledge_base(knowledge_base_id, tab="indexes"),
    )


async def delete_indexes(
    knowledge_base_id: KnowledgeBaseId,
    indexes: Annotated[list[IndexToDelete], Field(min_length=1)],
    ctx: Context,
) -> ApiPayload:
    """Delete indexes of a knowledge base, each in its vector store. This cannot be undone:
    confirm with the user."""
    services = services_of(ctx)
    body: dict[str, JsonValue] = {"indexes": [index.model_dump() for index in indexes]}
    with api_errors_to_tool_errors():
        outcome = await services.api.post(
            f"/knowledge-bases/{segment(knowledge_base_id)}/indexes/batch-delete", json=body
        )
    return ApiPayload(result=outcome)


def _embedding_params(embedding: ProviderSelection | None) -> dict[str, str | None]:
    if embedding is None:
        return {}
    return {
        "embedding_connection_id": embedding.connection_id,
        "embedding_model": embedding.model,
    }


def register_index_tools(mcp: FastMCP) -> None:
    mcp.tool(preview_chunking, annotations=READ_ONLY)
    mcp.tool(build_index, annotations=CREATES)
    mcp.tool(set_default_index, annotations=CHANGES)
    mcp.tool(delete_indexes, annotations=DESTRUCTIVE)
