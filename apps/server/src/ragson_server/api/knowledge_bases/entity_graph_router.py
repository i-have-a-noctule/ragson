import asyncio

from fastapi import APIRouter, Depends, Query, Response, status

from ragson_server.api.dependencies import provider_selection_errors_to_http
from ragson_server.api.knowledge_bases.dependencies import (
    ensure_known_knowledge_base_or_404,
    entity_graph_errors_to_http,
    requested_vector_store_target,
    role_embedding_model,
)
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.entity_graphs.schemas import (
    EntityGraphBatch,
    EntityGraphBatchRequest,
    EntityGraphBuildRequestBody,
    EntityGraphInfo,
    EntityGraphModels,
    ExtractionReceipt,
    ExtractionSubmission,
    IndexReference,
)
from ragson_server.application.entity_graphs.service import EntityGraphs
from ragson_server.application.indexes.stores import VectorStoreTarget
from ragson_server.composition import (
    get_client_leases,
    get_entity_graph_models,
    get_entity_graphs,
    get_index_build_stop_requested,
    get_settings,
)
from ragson_server.config import Settings

router = APIRouter(
    prefix="/knowledge-bases/{knowledge_base_id}/indexes/{index_id}/entity-graph",
    tags=["entity-graphs"],
)


def requested_index(
    knowledge_base_id: str,
    index_id: str,
    embedding_model: str | None = Query(
        default=None,
        min_length=1,
        description=(
            "The embedding model the index was built with; the Embedding role model if left out."
        ),
    ),
    role_model: str = Depends(role_embedding_model),
    target: VectorStoreTarget = Depends(requested_vector_store_target),
    settings: Settings = Depends(get_settings),
) -> IndexReference:
    ensure_known_knowledge_base_or_404(knowledge_base_id, settings)
    return IndexReference(
        knowledge_base_id=knowledge_base_id,
        index_id=index_id,
        embedding_model=embedding_model or role_model,
        target=target,
    )


@router.get("", response_model=EntityGraphInfo)
async def get_entity_graph(
    index: IndexReference = Depends(requested_index),
    entity_graphs: EntityGraphs = Depends(get_entity_graphs),
) -> EntityGraphInfo:
    with entity_graph_errors_to_http():
        return await entity_graphs.info(index)


@router.post("", status_code=status.HTTP_202_ACCEPTED, response_model=EntityGraphInfo)
async def build_entity_graph(
    body: EntityGraphBuildRequestBody,
    index: IndexReference = Depends(requested_index),
    entity_graphs: EntityGraphs = Depends(get_entity_graphs),
    models: EntityGraphModels = Depends(get_entity_graph_models),
    leases: ClientLeases = Depends(get_client_leases),
    stop_requested: asyncio.Event = Depends(get_index_build_stop_requested),
) -> EntityGraphInfo:
    with entity_graph_errors_to_http(), provider_selection_errors_to_http():
        await entity_graphs.start_build(index, body.extractor, models, leases, stop_requested)
        return await entity_graphs.info(index)


@router.post("/batches", response_model=EntityGraphBatch)
async def reserve_entity_graph_batch(
    body: EntityGraphBatchRequest,
    index: IndexReference = Depends(requested_index),
    entity_graphs: EntityGraphs = Depends(get_entity_graphs),
) -> EntityGraphBatch:
    with entity_graph_errors_to_http():
        return await entity_graphs.reserve_batch(index, body.size)


@router.post("/extractions", response_model=ExtractionReceipt)
async def save_entity_extractions(
    body: ExtractionSubmission,
    index: IndexReference = Depends(requested_index),
    entity_graphs: EntityGraphs = Depends(get_entity_graphs),
) -> ExtractionReceipt:
    with entity_graph_errors_to_http():
        return await entity_graphs.save_extractions(index, body)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
async def delete_entity_graph(
    index: IndexReference = Depends(requested_index),
    entity_graphs: EntityGraphs = Depends(get_entity_graphs),
) -> Response:
    with entity_graph_errors_to_http():
        await entity_graphs.delete(index)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
