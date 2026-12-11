from typing import Annotated

from fastmcp import Context, FastMCP
from pydantic import Field, JsonValue

from ragson_agent.mcp.annotations import CHANGES, CREATES, DESTRUCTIVE, READ_ONLY
from ragson_agent.mcp.payloads import items_of, segment
from ragson_agent.mcp.schemas.common import ApiPayload, ProviderSelection
from ragson_agent.mcp.schemas.knowledge_bases import (
    IndexBuildState,
    IndexBuildView,
    IndexListing,
    IndexRow,
    IndexToDelete,
)
from ragson_agent.mcp.services import AgentServices, services_of
from ragson_agent.mcp.tool_errors import api_errors_to_tool_errors

PREVIEW_DOCUMENTS_PER_PAGE = 3
MAXIMUM_PREVIEW_DOCUMENTS_PER_PAGE = 10

KnowledgeBaseId = Annotated[str, Field(min_length=1, description="The knowledge base id.")]
IndexId = Annotated[str, Field(min_length=1, description="An index id from list_indexes.")]
VectorStoreConnectionId = Annotated[
    str | None,
    Field(
        description=(
            "A vector store connection id from list_connections or list_indexes. Leave it out "
            "for the default vector store."
        )
    ),
]
Chunking = Annotated[
    dict[str, JsonValue],
    Field(
        description=(
            'A chunking config from get_index_options, with its "chunker" key, for example '
            '{"chunker": "recursive", "chunk_size": 1000, "chunk_overlap": 200}.'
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
) -> IndexBuildState:
    """Build an index of a published knowledge base. Returns at once.

    Poll get_index_build until status is ready. A contender searches one index with the
    embedding model it was built with, in the vector store it was built in. Leave embedding out
    to use the default embedding model. Build the same chunking in two vector stores to compare
    the stores; replace_default works only in the default vector store.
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
    return _build_state(
        services,
        IndexRow(
            index_id=submission.index_id,
            is_default=False,
            status=submission.status,
            vector_store_connection_id=submission.vector_store_connection_id,
        ),
        knowledge_base_id,
    )


async def list_indexes(knowledge_base_id: KnowledgeBaseId, ctx: Context) -> IndexListing:
    """List every index of a knowledge base, over every embedding model and vector store."""
    services = services_of(ctx)
    return IndexListing(
        knowledge_base_id=knowledge_base_id,
        indexes=await _indexes_of(services, knowledge_base_id),
        indexes_url=services.urls.knowledge_base(knowledge_base_id, tab="indexes"),
    )


async def get_index_build(
    knowledge_base_id: KnowledgeBaseId,
    index_id: IndexId,
    ctx: Context,
    vector_store_connection_id: VectorStoreConnectionId = None,
    embedding_model: str | None = None,
) -> IndexBuildState:
    """Read the state of one index build: status, progress step and error.

    Pass the embedding_model from list_indexes when the same index id exists under two
    embedding models.
    """
    services = services_of(ctx)
    indexes = await _indexes_of(services, knowledge_base_id)
    index = next(
        (
            row
            for row in indexes
            if row.index_id == index_id
            and (embedding_model is None or row.embedding_model == embedding_model)
            and (
                row.vector_store_connection_id == vector_store_connection_id
                if vector_store_connection_id is not None
                else row.in_default_vector_store is not False
            )
        ),
        None,
    )
    if index is None:
        index = IndexRow(index_id=index_id, is_default=False, status="unknown")
    return _build_state(services, index, knowledge_base_id)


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


async def _indexes_of(services: AgentServices, knowledge_base_id: str) -> list[IndexRow]:
    with api_errors_to_tool_errors():
        rows = await services.api.get(
            f"/knowledge-bases/{segment(knowledge_base_id)}/indexes",
            params={"every_embedding_model": True},
        )
    return [IndexRow.model_validate(row) for row in items_of(rows)]


def _embedding_params(embedding: ProviderSelection | None) -> dict[str, str | None]:
    if embedding is None:
        return {}
    return {
        "embedding_connection_id": embedding.connection_id,
        "embedding_model": embedding.model,
    }


def _build_state(
    services: AgentServices, index: IndexRow, knowledge_base_id: str
) -> IndexBuildState:
    next_steps = {
        "building": "Call get_index_build again until status is ready.",
        "ready": (
            "Ready. Use this index_id and vector_store_connection_id in a contender of "
            "create_experiment."
        ),
        "failed": f"The build failed: {index.error}.",
    }
    return IndexBuildState(
        knowledge_base_id=knowledge_base_id,
        index_id=index.index_id,
        vector_store_connection_id=index.vector_store_connection_id,
        status=index.status,
        progress=index.progress,
        error=index.error,
        knowledge_base_url=services.urls.knowledge_base(knowledge_base_id, tab="indexes"),
        next_step=next_steps.get(index.status, "Call list_indexes to see the index ids."),
    )


def register_index_tools(mcp: FastMCP) -> None:
    mcp.tool(preview_chunking, annotations=READ_ONLY)
    mcp.tool(build_index, annotations=CREATES)
    mcp.tool(list_indexes, annotations=READ_ONLY)
    mcp.tool(get_index_build, annotations=READ_ONLY)
    mcp.tool(set_default_index, annotations=CHANGES)
    mcp.tool(delete_indexes, annotations=DESTRUCTIVE)
