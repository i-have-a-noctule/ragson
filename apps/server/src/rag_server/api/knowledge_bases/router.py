from fastapi import APIRouter, Depends, HTTPException, Response, status

from rag_sdk.embeddings.base import EmbeddingModel
from rag_sdk.ingestion.errors import IngestionError
from rag_sdk.ingestion.pipeline import IngestionPipeline
from rag_sdk.ingestion.schemas import IngestionReport
from rag_sdk.knowledge.base import KnowledgeBaseLoader
from rag_sdk.knowledge.errors import UnknownKnowledgeBaseError
from rag_sdk.knowledge.schemas import KnowledgeBundle
from rag_sdk.vector_stores.base import VectorStore
from rag_server.api.knowledge_bases.dependencies import (
    get_index_build_pipeline,
    get_preview_embedding_model,
    get_requested_ingestion_pipeline,
    requested_embedding_model_name,
)
from rag_server.api.knowledge_bases.schemas import IngestRequestBody
from rag_server.application.indexes.errors import (
    DefaultIndexDeletionError,
    IndexBuildInProgressError,
    UnknownIndexError,
)
from rag_server.application.indexes.registry import IndexBuildRegistry
from rag_server.application.indexes.schemas import (
    IndexBuildRequest,
    IndexBuildSubmission,
    IndexInfo,
)
from rag_server.application.indexes.service import delete_index, list_indexes, start_index_build
from rag_server.application.ingestion.schemas import ChunkingPreview, ChunkingPreviewRequest
from rag_server.application.ingestion.service import preview_chunking
from rag_server.application.knowledge_bases.schemas import KnowledgeBaseInfo, KnowledgeBaseStatus
from rag_server.application.knowledge_bases.service import (
    ensure_knowledge_base_exists,
    knowledge_base_infos,
    knowledge_base_status,
    load_knowledge_base_bundle,
    run_ingestion,
)
from rag_server.composition import (
    get_index_build_registry,
    get_knowledge_base_loader,
    get_settings,
    get_vector_store,
)
from rag_server.config import Settings
from rag_server.infrastructure.local_models.errors import LocalModelNotDownloadedError
from rag_server.logging_config import get_logger

router = APIRouter(prefix="/knowledge-bases", tags=["knowledge-bases"])

logger = get_logger(__name__)


def ensure_known_knowledge_base_or_404(knowledge_base_id: str, settings: Settings) -> None:
    try:
        ensure_knowledge_base_exists(knowledge_base_id, settings)
    except UnknownKnowledgeBaseError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error


@router.get("", response_model=list[KnowledgeBaseInfo])
def list_knowledge_bases(
    embedding_model_name: str = Depends(requested_embedding_model_name),
    settings: Settings = Depends(get_settings),
    vector_store: VectorStore = Depends(get_vector_store),
) -> list[KnowledgeBaseInfo]:
    return knowledge_base_infos(settings, vector_store, embedding_model_name)


@router.post("/{knowledge_base_id}/ingest", response_model=IngestionReport)
async def ingest_knowledge_base(
    knowledge_base_id: str,
    body: IngestRequestBody | None = None,
    *,
    rebuild: bool = False,
    pipeline: IngestionPipeline = Depends(get_requested_ingestion_pipeline),
    settings: Settings = Depends(get_settings),
) -> IngestionReport:
    ensure_known_knowledge_base_or_404(knowledge_base_id, settings)
    chunking = body.chunking if body else None
    try:
        return await run_ingestion(pipeline, knowledge_base_id, chunking=chunking, rebuild=rebuild)
    except UnknownKnowledgeBaseError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except IngestionError as error:
        logger.warning("ingestion_failed", knowledge_base_id=knowledge_base_id, error=str(error))
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except LocalModelNotDownloadedError as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error


@router.get("/{knowledge_base_id}/status", response_model=KnowledgeBaseStatus)
def get_knowledge_base_status(
    knowledge_base_id: str,
    embedding_model_name: str = Depends(requested_embedding_model_name),
    settings: Settings = Depends(get_settings),
    vector_store: VectorStore = Depends(get_vector_store),
) -> KnowledgeBaseStatus:
    ensure_known_knowledge_base_or_404(knowledge_base_id, settings)
    return knowledge_base_status(knowledge_base_id, vector_store, embedding_model_name)


@router.get("/{knowledge_base_id}/indexes", response_model=list[IndexInfo])
def list_knowledge_base_indexes(
    knowledge_base_id: str,
    embedding_model_name: str = Depends(requested_embedding_model_name),
    settings: Settings = Depends(get_settings),
    vector_store: VectorStore = Depends(get_vector_store),
    registry: IndexBuildRegistry = Depends(get_index_build_registry),
) -> list[IndexInfo]:
    ensure_known_knowledge_base_or_404(knowledge_base_id, settings)
    return list_indexes(knowledge_base_id, vector_store, embedding_model_name, registry)


@router.post(
    "/{knowledge_base_id}/indexes",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=IndexBuildSubmission,
)
async def build_knowledge_base_index(
    knowledge_base_id: str,
    request: IndexBuildRequest,
    pipeline: IngestionPipeline = Depends(get_index_build_pipeline),
    registry: IndexBuildRegistry = Depends(get_index_build_registry),
    settings: Settings = Depends(get_settings),
) -> IndexBuildSubmission:
    ensure_known_knowledge_base_or_404(knowledge_base_id, settings)
    try:
        build = start_index_build(knowledge_base_id, request, pipeline, registry)
    except IndexBuildInProgressError as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    return IndexBuildSubmission(
        knowledge_base_id=knowledge_base_id, index_id=build.index_id, status=build.status
    )


@router.delete("/{knowledge_base_id}/indexes/{index_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_knowledge_base_index(
    knowledge_base_id: str,
    index_id: str,
    embedding_model_name: str = Depends(requested_embedding_model_name),
    settings: Settings = Depends(get_settings),
    vector_store: VectorStore = Depends(get_vector_store),
    registry: IndexBuildRegistry = Depends(get_index_build_registry),
) -> Response:
    ensure_known_knowledge_base_or_404(knowledge_base_id, settings)
    try:
        delete_index(knowledge_base_id, index_id, vector_store, embedding_model_name, registry)
    except UnknownIndexError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except (DefaultIndexDeletionError, IndexBuildInProgressError) as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def load_bundle_or_404(
    knowledge_base_id: str, loader: KnowledgeBaseLoader, settings: Settings
) -> KnowledgeBundle:
    try:
        return load_knowledge_base_bundle(knowledge_base_id, loader, settings)
    except UnknownKnowledgeBaseError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error


@router.post("/{knowledge_base_id}/chunking-preview", response_model=ChunkingPreview)
def preview_knowledge_base_chunking(
    knowledge_base_id: str,
    request: ChunkingPreviewRequest,
    settings: Settings = Depends(get_settings),
    loader: KnowledgeBaseLoader = Depends(get_knowledge_base_loader),
    embedding_model: EmbeddingModel = Depends(get_preview_embedding_model),
) -> ChunkingPreview:
    bundle = load_bundle_or_404(knowledge_base_id, loader, settings)
    return preview_chunking(bundle, request, embedding_model)
