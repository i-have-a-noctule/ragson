import asyncio
from pathlib import Path

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Response,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse

from ragson_sdk.authoring.schemas import BundleComposerName
from ragson_sdk.chunking.catalog import chunker_catalog
from ragson_sdk.chunking.schemas import ChunkContextMode, ChunkerCatalog
from ragson_sdk.chunks.schemas import KnowledgeBaseVocabulary
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.embeddings.errors import (
    EmbeddingDimensionsUnsupportedError,
    LateChunkingUnsupportedError,
)
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.ingestion.errors import IngestionError
from ragson_sdk.ingestion.index_options import IndexOptions
from ragson_sdk.ingestion.pipeline import IngestionPipeline
from ragson_sdk.ingestion.schemas import IngestionReport
from ragson_sdk.knowledge.base import KnowledgeBaseLoader
from ragson_sdk.knowledge.errors import UnknownKnowledgeBaseError
from ragson_sdk.knowledge.schemas import KnowledgeBundle
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.lexical_stores.errors import LexicalStoreOperationError
from ragson_sdk.vector_stores.errors import (
    ChunkLimitExceededError,
    QuantizationUnsupportedError,
    VectorStoreOperationError,
)
from ragson_server.api.batch_deletion import BatchDeletion
from ragson_server.api.dependencies import (
    provider_selection_errors_to_http,
    vector_store_target_errors_to_http,
)
from ragson_server.api.knowledge_bases.dependencies import (
    ensure_known_knowledge_base_or_404,
    get_default_index_reading,
    get_every_vector_store_target,
    get_index_build_batching,
    get_index_build_pipeline,
    get_index_build_target,
    get_knowledge_base_draft_service,
    get_knowledge_base_tables,
    get_organiser_model_resolver,
    get_preview_embedding_model,
    get_requested_ingestion_pipeline,
    index_deletion_errors_to_http,
    knowledge_base_contents_errors_to_http,
    knowledge_base_draft_errors_to_http,
    parser_options_or_http,
    requested_draft_parser,
    requested_embedding_model_name,
    requested_language_model_selection,
    requested_parser,
    requested_vector_store_target,
    role_embedding_model,
)
from ragson_server.api.knowledge_bases.schemas import (
    IndexBatchDeleteRequest,
    IngestRequestBody,
    KnowledgeBaseBatchDeleteRequest,
)
from ragson_server.api.schemas import BatchDeleteResult
from ragson_server.api.testsets.dependencies import get_testset_service
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.document_parses.resolution import DocumentParserResolver
from ragson_server.application.document_parses.schemas import FilePages, ParseSize
from ragson_server.application.document_parses.service import DocumentParses
from ragson_server.application.entity_graphs.errors import EntityGraphBuildInProgressError
from ragson_server.application.entity_graphs.service import EntityGraphs
from ragson_server.application.indexes.defaults import RECORD_STORE_FAILURES, DefaultIndexes
from ragson_server.application.indexes.errors import (
    IndexAlreadyDefaultError,
    IndexBuildInProgressError,
    UnknownIndexError,
    VectorStoreNotDefaultError,
)
from ragson_server.application.indexes.option_catalog import index_option_catalog
from ragson_server.application.indexes.registry import IndexBuildRegistry
from ragson_server.application.indexes.schemas import (
    IndexBuildBatching,
    IndexBuildRequest,
    IndexBuildSubmission,
    IndexInfo,
    IndexOptionCatalog,
)
from ragson_server.application.indexes.service import (
    delete_index,
    has_any_default_index,
    list_indexes_in_every_store,
    list_indexes_of_every_embedding_model,
    make_default_index,
    start_index_build,
    with_entity_graphs,
)
from ragson_server.application.indexes.stores import VectorStoreTarget, VectorStoreTargets
from ragson_server.application.ingestion.errors import UnknownPreviewDocumentError
from ragson_server.application.ingestion.schemas import ChunkingPreview, ChunkingPreviewRequest
from ragson_server.application.ingestion.service import preview_chunking
from ragson_server.application.knowledge_base_drafts.file_routes import file_handling
from ragson_server.application.knowledge_base_drafts.organisers import OrganiserModelResolver
from ragson_server.application.knowledge_base_drafts.schemas import (
    DraftFileContent,
    DraftOrganiserInfo,
    DraftTreeEntry,
    FileHandling,
    KnowledgeBaseDraft,
)
from ragson_server.application.knowledge_base_drafts.service import KnowledgeBaseDraftService
from ragson_server.application.knowledge_bases.contents import (
    knowledge_base_original,
    knowledge_base_tree,
    read_knowledge_base_file,
)
from ragson_server.application.knowledge_bases.schemas import (
    KnowledgeBaseDetails,
    KnowledgeBaseInfo,
    KnowledgeBaseStatus,
)
from ragson_server.application.knowledge_bases.service import (
    DefaultIndexReading,
    knowledge_base_infos,
    knowledge_base_status,
    load_knowledge_base_bundle,
    run_ingestion,
)
from ragson_server.application.knowledge_bases.tables import KnowledgeBaseTables
from ragson_server.application.providers.resolution import ProviderSelectionResolver
from ragson_server.application.providers.role_schemas import ProviderSelection
from ragson_server.application.strategies.factory import StrategyFactory
from ragson_server.application.testsets.service import TestsetService
from ragson_server.composition import (
    get_client_leases,
    get_default_indexes,
    get_document_parser_resolver,
    get_document_parses,
    get_entity_graphs,
    get_graph_store,
    get_index_build_registry,
    get_knowledge_base_loader,
    get_lexical_store,
    get_provider_selection_resolver,
    get_reindex_lock,
    get_settings,
    get_strategy_factory,
    get_vector_store_targets,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.local_models.errors import LocalModelNotDownloadedError
from ragson_server.logging_config import get_logger

router = APIRouter(prefix="/knowledge-bases", tags=["knowledge-bases"])

logger = get_logger(__name__)


@router.get("", response_model=list[KnowledgeBaseInfo])
async def list_knowledge_bases(
    reading: DefaultIndexReading = Depends(get_default_index_reading),
    settings: Settings = Depends(get_settings),
) -> list[KnowledgeBaseInfo]:
    return await knowledge_base_infos(settings, reading)


@router.post("/batch-delete", response_model=BatchDeleteResult)
async def batch_delete_knowledge_bases(
    request: KnowledgeBaseBatchDeleteRequest,
    service: KnowledgeBaseDraftService = Depends(get_knowledge_base_draft_service),
    targets: list[VectorStoreTarget] = Depends(get_every_vector_store_target),
    graph_store: GraphStore | None = Depends(get_graph_store),
    lexical_store: LexicalStore = Depends(get_lexical_store),
    index_builds: IndexBuildRegistry = Depends(get_index_build_registry),
    entity_graphs: EntityGraphs = Depends(get_entity_graphs),
    testset_service: TestsetService = Depends(get_testset_service),
    reindex_lock: asyncio.Lock = Depends(get_reindex_lock),
) -> BatchDeleteResult:
    batch = BatchDeletion()
    for knowledge_base_id in request.knowledge_base_ids:
        with batch.deleting(knowledge_base_id), knowledge_base_draft_errors_to_http():
            await service.delete_knowledge_base(
                knowledge_base_id,
                vector_store_targets=targets,
                entity_graphs=entity_graphs,
                graph_store=graph_store,
                lexical_store=lexical_store,
                index_builds=index_builds,
                testset_service=testset_service,
                reindex_lock=reindex_lock,
            )
    result = batch.result()
    logger.info(
        "knowledge_bases_batch_deleted",
        deleted=result.deleted,
        failed=[failure.id for failure in result.failures],
    )
    return result


@router.post("/{knowledge_base_id}/ingest", response_model=IngestionReport)
async def ingest_knowledge_base(
    knowledge_base_id: str,
    body: IngestRequestBody | None = None,
    *,
    rebuild: bool = False,
    pipeline: IngestionPipeline = Depends(get_requested_ingestion_pipeline),
    settings: Settings = Depends(get_settings),
    tables: KnowledgeBaseTables = Depends(get_knowledge_base_tables),
    defaults: DefaultIndexes = Depends(get_default_indexes),
) -> IngestionReport:
    ensure_known_knowledge_base_or_404(knowledge_base_id, settings)
    chunking = body.chunking if body else None
    try:
        report = await run_ingestion(
            pipeline, knowledge_base_id, chunking=chunking, rebuild=rebuild, tables=tables
        )
    except UnknownKnowledgeBaseError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except (IngestionError, ChunkLimitExceededError, LateChunkingUnsupportedError) as error:
        logger.warning("ingestion_failed", knowledge_base_id=knowledge_base_id, error=str(error))
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except LocalModelNotDownloadedError as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    try:
        await defaults.record(
            knowledge_base_id, pipeline.vector_store_connection_id, pipeline.embedding_model_name
        )
    except RECORD_STORE_FAILURES:
        logger.exception("default_index_record_failed", knowledge_base_id=knowledge_base_id)
    return report


@router.get("/{knowledge_base_id}/status", response_model=KnowledgeBaseStatus)
async def get_knowledge_base_status(
    knowledge_base_id: str,
    reading: DefaultIndexReading = Depends(get_default_index_reading),
    settings: Settings = Depends(get_settings),
) -> KnowledgeBaseStatus:
    ensure_known_knowledge_base_or_404(knowledge_base_id, settings)
    return await knowledge_base_status(knowledge_base_id, settings, reading)


@router.get("/{knowledge_base_id}/vocabulary", response_model=KnowledgeBaseVocabulary)
async def get_knowledge_base_vocabulary(
    knowledge_base_id: str,
    strategy_factory: StrategyFactory = Depends(get_strategy_factory),
    settings: Settings = Depends(get_settings),
) -> KnowledgeBaseVocabulary:
    """The values a retrieval scope can choose, so a contender filters by real values only."""
    ensure_known_knowledge_base_or_404(knowledge_base_id, settings)
    return await strategy_factory.vocabularies.vocabulary([knowledge_base_id])


@router.get("/{knowledge_base_id}/files", response_model=list[DraftTreeEntry])
def list_knowledge_base_files(
    knowledge_base_id: str, settings: Settings = Depends(get_settings)
) -> list[DraftTreeEntry]:
    with knowledge_base_contents_errors_to_http():
        return knowledge_base_tree(knowledge_base_id, settings)


@router.get(
    "/{knowledge_base_id}/files/{file_path:path}/original",
    response_class=FileResponse,
    responses={status.HTTP_200_OK: {"content": {"application/octet-stream": {}}}},
)
def download_knowledge_base_original(
    knowledge_base_id: str, file_path: str, settings: Settings = Depends(get_settings)
) -> FileResponse:
    with knowledge_base_contents_errors_to_http():
        original = knowledge_base_original(knowledge_base_id, file_path, settings)
    return FileResponse(original, filename=original.name)


@router.get("/{knowledge_base_id}/files/{file_path:path}", response_model=DraftFileContent)
def get_knowledge_base_file(
    knowledge_base_id: str, file_path: str, settings: Settings = Depends(get_settings)
) -> DraftFileContent:
    with knowledge_base_contents_errors_to_http():
        return read_knowledge_base_file(knowledge_base_id, file_path, settings)


@router.get("/{knowledge_base_id}/indexes", response_model=list[IndexInfo])
async def list_knowledge_base_indexes(
    knowledge_base_id: str,
    *,
    every_embedding_model: bool = False,
    embedding_model_name: str = Depends(requested_embedding_model_name),
    role_model: str = Depends(role_embedding_model),
    settings: Settings = Depends(get_settings),
    targets: list[VectorStoreTarget] = Depends(get_every_vector_store_target),
    registry: IndexBuildRegistry = Depends(get_index_build_registry),
    defaults: DefaultIndexes = Depends(get_default_indexes),
    entity_graphs: EntityGraphs = Depends(get_entity_graphs),
) -> list[IndexInfo]:
    ensure_known_knowledge_base_or_404(knowledge_base_id, settings)
    if every_embedding_model:
        indexes = await list_indexes_of_every_embedding_model(
            knowledge_base_id,
            targets,
            registry,
            defaults=defaults,
            current_embedding_model=role_model,
        )
    else:
        indexes = await list_indexes_in_every_store(
            knowledge_base_id,
            targets,
            embedding_model_name,
            registry,
            defaults=defaults,
            current_embedding_model=role_model,
        )
    return await with_entity_graphs(indexes, targets, entity_graphs)


@router.post(
    "/{knowledge_base_id}/indexes",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=IndexBuildSubmission,
)
async def build_knowledge_base_index(
    knowledge_base_id: str,
    request: IndexBuildRequest,
    target: VectorStoreTarget = Depends(get_index_build_target),
    pipeline: IngestionPipeline = Depends(get_index_build_pipeline),
    registry: IndexBuildRegistry = Depends(get_index_build_registry),
    settings: Settings = Depends(get_settings),
    tables: KnowledgeBaseTables = Depends(get_knowledge_base_tables),
    batching: IndexBuildBatching = Depends(get_index_build_batching),
    resolver: ProviderSelectionResolver = Depends(get_provider_selection_resolver),
    leases: ClientLeases = Depends(get_client_leases),
    targets: VectorStoreTargets = Depends(get_vector_store_targets),
    parsers: DocumentParserResolver = Depends(get_document_parser_resolver),
) -> IndexBuildSubmission:
    ensure_known_knowledge_base_or_404(knowledge_base_id, settings)
    request = request.model_copy(
        update={"options": await parser_options_or_http(request.options, parsers)}
    )
    try:
        has_default_index = await has_any_default_index(knowledge_base_id, targets)
    except VectorStoreOperationError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error
    if request.chunking.chunk_context is ChunkContextMode.CONTEXTUAL:
        with provider_selection_errors_to_http():
            await resolver.resolve_chunk_context_llm()
    try:
        build = start_index_build(
            knowledge_base_id,
            request,
            pipeline,
            registry,
            tables,
            batching,
            target=target,
            leases=leases,
            has_default_index=has_default_index,
        )
    except (IndexBuildInProgressError, VectorStoreNotDefaultError) as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except (
        LateChunkingUnsupportedError,
        EmbeddingDimensionsUnsupportedError,
        QuantizationUnsupportedError,
    ) as error:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)
        ) from error
    return IndexBuildSubmission(
        knowledge_base_id=knowledge_base_id,
        index_id=build.index_id,
        status=build.status,
        vector_store_connection_id=build.vector_store_connection_id,
    )


@router.delete("/{knowledge_base_id}/indexes/{index_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_knowledge_base_index(
    knowledge_base_id: str,
    index_id: str,
    embedding_model_name: str = Depends(requested_embedding_model_name),
    settings: Settings = Depends(get_settings),
    target: VectorStoreTarget = Depends(requested_vector_store_target),
    lexical_store: LexicalStore = Depends(get_lexical_store),
    registry: IndexBuildRegistry = Depends(get_index_build_registry),
    entity_graphs: EntityGraphs = Depends(get_entity_graphs),
) -> Response:
    ensure_known_knowledge_base_or_404(knowledge_base_id, settings)
    with index_deletion_errors_to_http():
        await delete_index(
            knowledge_base_id,
            index_id,
            target,
            lexical_store,
            embedding_model_name,
            registry,
            entity_graphs,
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{knowledge_base_id}/indexes/batch-delete", response_model=BatchDeleteResult)
async def batch_delete_knowledge_base_indexes(
    knowledge_base_id: str,
    request: IndexBatchDeleteRequest,
    settings: Settings = Depends(get_settings),
    targets: VectorStoreTargets = Depends(get_vector_store_targets),
    lexical_store: LexicalStore = Depends(get_lexical_store),
    registry: IndexBuildRegistry = Depends(get_index_build_registry),
    entity_graphs: EntityGraphs = Depends(get_entity_graphs),
) -> BatchDeleteResult:
    ensure_known_knowledge_base_or_404(knowledge_base_id, settings)
    batch = BatchDeletion()
    for reference in request.indexes:
        with (
            batch.deleting(reference.record_id),
            vector_store_target_errors_to_http(),
            index_deletion_errors_to_http(),
        ):
            await delete_index(
                knowledge_base_id,
                reference.index_id,
                await targets.target(reference.vector_store_connection_id),
                lexical_store,
                reference.embedding_model,
                registry,
                entity_graphs,
            )
    result = batch.result()
    logger.info(
        "knowledge_base_indexes_batch_deleted",
        knowledge_base_id=knowledge_base_id,
        deleted=result.deleted,
        failed=[failure.id for failure in result.failures],
    )
    return result


@router.post(
    "/{knowledge_base_id}/indexes/{index_id}/default", status_code=status.HTTP_204_NO_CONTENT
)
async def make_knowledge_base_index_default(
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
    settings: Settings = Depends(get_settings),
    target: VectorStoreTarget = Depends(requested_vector_store_target),
    lexical_store: LexicalStore = Depends(get_lexical_store),
    registry: IndexBuildRegistry = Depends(get_index_build_registry),
    entity_graphs: EntityGraphs = Depends(get_entity_graphs),
    defaults: DefaultIndexes = Depends(get_default_indexes),
    every_target: list[VectorStoreTarget] = Depends(get_every_vector_store_target),
) -> Response:
    ensure_known_knowledge_base_or_404(knowledge_base_id, settings)
    try:
        await make_default_index(
            knowledge_base_id,
            index_id,
            target,
            lexical_store,
            embedding_model or role_model,
            registry,
            entity_graphs,
            defaults=defaults,
            every_target=every_target,
            current_embedding_model=role_model,
        )
    except UnknownIndexError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except (
        IndexAlreadyDefaultError,
        IndexBuildInProgressError,
        EntityGraphBuildInProgressError,
    ) as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
    except (VectorStoreOperationError, LexicalStoreOperationError, *RECORD_STORE_FAILURES) as error:
        logger.error(
            "index_make_default_failed",
            knowledge_base_id=knowledge_base_id,
            index_id=index_id,
            error=str(error),
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(error)
        ) from error
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def load_bundle_or_404(
    knowledge_base_id: str,
    loader: KnowledgeBaseLoader,
    settings: Settings,
    parse_root: Path | None = None,
) -> KnowledgeBundle:
    try:
        return load_knowledge_base_bundle(
            knowledge_base_id, loader, settings, parse_root=parse_root
        )
    except UnknownKnowledgeBaseError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error


@router.post("/{knowledge_base_id}/chunking-preview", response_model=ChunkingPreview)
async def preview_knowledge_base_chunking(
    knowledge_base_id: str,
    request: ChunkingPreviewRequest,
    settings: Settings = Depends(get_settings),
    loader: KnowledgeBaseLoader = Depends(get_knowledge_base_loader),
    embedding_model: EmbeddingModel = Depends(get_preview_embedding_model),
    parses: DocumentParses = Depends(get_document_parses),
    parsers: DocumentParserResolver = Depends(get_document_parser_resolver),
) -> ChunkingPreview:
    options = await parser_options_or_http(request.options, parsers)
    bundle = await run_blocking(
        BlockingPool.FILES_AND_CPU,
        load_bundle_or_404,
        knowledge_base_id,
        loader,
        settings,
        parses.parse_root(knowledge_base_id, options),
    )
    try:
        return await preview_chunking(
            bundle,
            request,
            embedding_model,
            asset_paths_without_variant=await parses.asset_paths_without_variant(
                knowledge_base_id, options
            ),
        )
    except UnknownPreviewDocumentError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error


@router.post(
    "/{knowledge_base_id}/draft",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=KnowledgeBaseDraft,
)
async def create_knowledge_base_draft(
    knowledge_base_id: str,
    files: list[UploadFile] = File(...),
    title: str | None = Form(default=None),
    composer: BundleComposerName | None = Form(default=None),
    language_model: ProviderSelection | None = Depends(requested_language_model_selection),
    parser_options: IndexOptions = Depends(requested_draft_parser),
    service: KnowledgeBaseDraftService = Depends(get_knowledge_base_draft_service),
) -> KnowledgeBaseDraft:
    with provider_selection_errors_to_http(), knowledge_base_draft_errors_to_http():
        return await service.start_draft(
            knowledge_base_id,
            title=title,
            uploads=files,
            composer=composer,
            language_model=language_model,
            parser_options=parser_options,
        )


@router.get("/organisers", response_model=list[DraftOrganiserInfo])
async def list_draft_organisers(
    organisers: OrganiserModelResolver = Depends(get_organiser_model_resolver),
) -> list[DraftOrganiserInfo]:
    return await organisers.organisers()


@router.get("/file-handling", response_model=FileHandling)
def get_file_handling(settings: Settings = Depends(get_settings)) -> FileHandling:
    return file_handling(settings.default_tabular_strategy)


@router.get("/index-options", response_model=IndexOptionCatalog)
async def get_index_options(
    parsers: DocumentParserResolver = Depends(get_document_parser_resolver),
) -> IndexOptionCatalog:
    return await index_option_catalog(parsers)


@router.get("/chunkers", response_model=list[ChunkerCatalog])
def get_chunker_catalog() -> list[ChunkerCatalog]:
    return chunker_catalog()


@router.post(
    "/{knowledge_base_id}/draft/import",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=KnowledgeBaseDraft,
)
async def import_knowledge_base_bundle(
    knowledge_base_id: str,
    files: list[UploadFile] = File(...),
    relative_paths: list[str] = Form(default=[]),
    title: str | None = Form(default=None),
    service: KnowledgeBaseDraftService = Depends(get_knowledge_base_draft_service),
) -> KnowledgeBaseDraft:
    with knowledge_base_draft_errors_to_http():
        return await service.start_import(
            knowledge_base_id, title=title, uploads=files, relative_paths=relative_paths
        )


@router.post("/file-pages", response_model=list[FilePages])
async def count_file_pages(
    files: list[UploadFile] = File(...),
    service: KnowledgeBaseDraftService = Depends(get_knowledge_base_draft_service),
) -> list[FilePages]:
    """The pages of files before an upload, so a paid parser shows its size first."""
    with knowledge_base_draft_errors_to_http():
        return await service.count_upload_pages(files)


@router.get("/{knowledge_base_id}/parse-size", response_model=ParseSize)
async def get_parse_size(
    knowledge_base_id: str,
    options: IndexOptions = Depends(requested_parser),
    parses: DocumentParses = Depends(get_document_parses),
    settings: Settings = Depends(get_settings),
) -> ParseSize:
    ensure_known_knowledge_base_or_404(knowledge_base_id, settings)
    return await parses.size(knowledge_base_id, options)


@router.get("/{knowledge_base_id}/draft", response_model=KnowledgeBaseDraft)
def get_knowledge_base_draft(
    knowledge_base_id: str,
    service: KnowledgeBaseDraftService = Depends(get_knowledge_base_draft_service),
) -> KnowledgeBaseDraft:
    with knowledge_base_draft_errors_to_http():
        return service.get_draft(knowledge_base_id)


@router.get(
    "/{knowledge_base_id}/draft/files/{file_path:path}/original",
    response_class=FileResponse,
    responses={status.HTTP_200_OK: {"content": {"application/octet-stream": {}}}},
)
def download_knowledge_base_draft_original(
    knowledge_base_id: str,
    file_path: str,
    service: KnowledgeBaseDraftService = Depends(get_knowledge_base_draft_service),
) -> FileResponse:
    with knowledge_base_draft_errors_to_http():
        original = service.draft_original(knowledge_base_id, file_path)
    return FileResponse(original, filename=original.name)


@router.get("/{knowledge_base_id}/draft/files/{file_path:path}", response_model=DraftFileContent)
def get_knowledge_base_draft_file(
    knowledge_base_id: str,
    file_path: str,
    service: KnowledgeBaseDraftService = Depends(get_knowledge_base_draft_service),
) -> DraftFileContent:
    with knowledge_base_draft_errors_to_http():
        return service.read_draft_file(knowledge_base_id, file_path)


@router.post("/{knowledge_base_id}/draft/publish", response_model=KnowledgeBaseDraft)
async def publish_knowledge_base_draft(
    knowledge_base_id: str,
    service: KnowledgeBaseDraftService = Depends(get_knowledge_base_draft_service),
    reindex_lock: asyncio.Lock = Depends(get_reindex_lock),
) -> KnowledgeBaseDraft:
    with knowledge_base_draft_errors_to_http():
        return await service.publish_draft(knowledge_base_id, reindex_lock=reindex_lock)


@router.delete("/{knowledge_base_id}/draft", status_code=status.HTTP_204_NO_CONTENT)
async def discard_knowledge_base_draft(
    knowledge_base_id: str,
    service: KnowledgeBaseDraftService = Depends(get_knowledge_base_draft_service),
) -> Response:
    with knowledge_base_draft_errors_to_http():
        await service.discard_draft(knowledge_base_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/{knowledge_base_id}", response_model=KnowledgeBaseStatus)
async def update_knowledge_base_details(
    knowledge_base_id: str,
    details: KnowledgeBaseDetails,
    reading: DefaultIndexReading = Depends(get_default_index_reading),
    settings: Settings = Depends(get_settings),
    service: KnowledgeBaseDraftService = Depends(get_knowledge_base_draft_service),
) -> KnowledgeBaseStatus:
    with knowledge_base_draft_errors_to_http():
        service.update_details(knowledge_base_id, details)
    return await knowledge_base_status(knowledge_base_id, settings, reading)


@router.delete("/{knowledge_base_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_knowledge_base(
    knowledge_base_id: str,
    service: KnowledgeBaseDraftService = Depends(get_knowledge_base_draft_service),
    targets: list[VectorStoreTarget] = Depends(get_every_vector_store_target),
    graph_store: GraphStore | None = Depends(get_graph_store),
    lexical_store: LexicalStore = Depends(get_lexical_store),
    index_builds: IndexBuildRegistry = Depends(get_index_build_registry),
    entity_graphs: EntityGraphs = Depends(get_entity_graphs),
    testset_service: TestsetService = Depends(get_testset_service),
    reindex_lock: asyncio.Lock = Depends(get_reindex_lock),
) -> Response:
    with knowledge_base_draft_errors_to_http():
        await service.delete_knowledge_base(
            knowledge_base_id,
            vector_store_targets=targets,
            entity_graphs=entity_graphs,
            graph_store=graph_store,
            lexical_store=lexical_store,
            index_builds=index_builds,
            testset_service=testset_service,
            reindex_lock=reindex_lock,
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
