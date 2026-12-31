import asyncio
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

from ragson_sdk.chunking.schemas import ChunkingConfig
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.core.progress import ProgressListener, ignore_progress
from ragson_sdk.core.schemas import DEFAULT_INDEX_ID
from ragson_sdk.ingestion.index_options import IndexOptions
from ragson_sdk.ingestion.pipeline import IngestionPipeline
from ragson_sdk.ingestion.schemas import IngestionReport, IngestionRequest
from ragson_sdk.knowledge.base import KnowledgeBaseLoader
from ragson_sdk.knowledge.errors import UnknownKnowledgeBaseError
from ragson_sdk.knowledge.okf_loader import bundle_title, count_concept_files
from ragson_sdk.knowledge.schemas import KnowledgeBaseSource, KnowledgeBundle
from ragson_sdk.lexical.schemas import TextLanguage
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.lexical_stores.schemas import LexicalCollection
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.naming import collection_name_for, lexical_collection_name_for
from ragson_sdk.vector_stores.schemas import CollectionManifest, VectorCollection
from ragson_server.application.indexes.defaults import DefaultIndexes
from ragson_server.application.indexes.stores import VectorStoreTarget
from ragson_server.application.knowledge_base_drafts.parse_cache import assets_without_parse
from ragson_server.application.knowledge_base_drafts.storage import (
    origin_of,
    read_upload_manifest,
    upload_paths,
)
from ragson_server.application.knowledge_bases.errors import (
    KnowledgeBaseNotIngestedError,
    KnowledgeBaseNotParsedError,
)
from ragson_server.application.knowledge_bases.registry import available_knowledge_bases
from ragson_server.application.knowledge_bases.schemas import (
    KnowledgeBaseInfo,
    KnowledgeBaseOrigin,
    KnowledgeBaseSourceFile,
    KnowledgeBaseStatus,
)
from ragson_server.application.knowledge_bases.tables import KnowledgeBaseTables
from ragson_server.config import Settings

_ingest_locks_by_knowledge_base: dict[str, asyncio.Lock] = {}
_last_ingestion_errors_by_knowledge_base: dict[str, str] = {}


def last_ingestion_error_for(knowledge_base_id: str) -> str | None:
    return _last_ingestion_errors_by_knowledge_base.get(knowledge_base_id)


def ingest_lock_for(knowledge_base_id: str) -> asyncio.Lock:
    return _ingest_locks_by_knowledge_base.setdefault(knowledge_base_id, asyncio.Lock())


def forget_knowledge_base_state(knowledge_base_id: str) -> None:
    _ingest_locks_by_knowledge_base.pop(knowledge_base_id, None)
    _last_ingestion_errors_by_knowledge_base.pop(knowledge_base_id, None)


def ensure_knowledge_base_exists(knowledge_base_id: str, settings: Settings) -> None:
    known_knowledge_base_ids = set(available_knowledge_bases(settings.knowledge_bases_directory))
    if knowledge_base_id not in known_knowledge_base_ids:
        raise UnknownKnowledgeBaseError(knowledge_base_id=knowledge_base_id)


def load_knowledge_base_bundle(
    knowledge_base_id: str,
    loader: KnowledgeBaseLoader,
    settings: Settings,
    *,
    parse_root: Path | None = None,
) -> KnowledgeBundle:
    ensure_knowledge_base_exists(knowledge_base_id, settings)
    return loader.load(
        KnowledgeBaseSource(
            knowledge_base_id=knowledge_base_id,
            root=settings.knowledge_bases_directory / knowledge_base_id,
            parse_root=parse_root,
        )
    )


def _is_file_inside(knowledge_base_root: Path, concept_path: str) -> bool:
    resolved_root = knowledge_base_root.resolve()
    resolved_concept_path = (resolved_root / concept_path).resolve()
    return resolved_concept_path.is_relative_to(resolved_root) and resolved_concept_path.is_file()


def existing_concept_paths(
    knowledge_base_root: Path, concept_paths: Sequence[str]
) -> tuple[str, ...]:
    return tuple(
        concept_path
        for concept_path in concept_paths
        if _is_file_inside(knowledge_base_root, concept_path)
    )


def is_index_ready(
    manifest: CollectionManifest | None, lexical_collection: LexicalCollection | None
) -> bool:
    """An index answers only when both stores hold the same finished ingestion."""
    if manifest is None or manifest.building:
        return False
    lexical_manifest = lexical_collection.manifest if lexical_collection else None
    return (
        lexical_manifest is not None
        and lexical_manifest.last_ingested_at == manifest.last_ingested_at
    )


async def ensure_knowledge_base_files_ready(
    knowledge_base_ids: Sequence[str], settings: Settings
) -> None:
    """A strategy without an index reads the parses, so every original needs one."""
    for knowledge_base_id in knowledge_base_ids:
        ensure_knowledge_base_exists(knowledge_base_id, settings)
        missing_parses = await run_blocking(
            BlockingPool.FILES_AND_CPU,
            assets_without_parse,
            settings.knowledge_bases_directory / knowledge_base_id,
        )
        if missing_parses:
            raise KnowledgeBaseNotParsedError(
                knowledge_base_id=knowledge_base_id, missing_count=len(missing_parses)
            )


async def ensure_knowledge_bases_ready(
    knowledge_base_ids: Sequence[str],
    settings: Settings,
    vector_store: VectorStore,
    lexical_store: LexicalStore,
    embedding_model_name: str,
    index_ids: Sequence[str],
    *,
    vector_store_connection_id: str,
    vector_store_name: str | None = None,
) -> None:
    for knowledge_base_id in knowledge_base_ids:
        ensure_knowledge_base_exists(knowledge_base_id, settings)
        for index_id in index_ids:
            collection = collection_name_for(knowledge_base_id, embedding_model_name, index_id)
            manifest = await vector_store.read_manifest(collection)
            lexical_collection = await lexical_store.describe_collection(
                lexical_collection_name_for(collection, vector_store_connection_id)
            )
            if not is_index_ready(manifest, lexical_collection):
                raise KnowledgeBaseNotIngestedError(
                    knowledge_base_id=knowledge_base_id,
                    index_id=index_id,
                    vector_store_name=vector_store_name,
                )


async def run_ingestion(
    pipeline: IngestionPipeline,
    knowledge_base_id: str,
    *,
    chunking: ChunkingConfig | None,
    rebuild: bool,
    tables: KnowledgeBaseTables,
    index_id: str = DEFAULT_INDEX_ID,
    options: IndexOptions | None = None,
    progress: ProgressListener = ignore_progress,
    use_provider_batch: bool = False,
    stop_requested: asyncio.Event | None = None,
) -> IngestionReport:
    is_default_index = index_id == DEFAULT_INDEX_ID
    lock = ingest_lock_for(knowledge_base_id)
    request = IngestionRequest(
        knowledge_base_id=knowledge_base_id,
        index_id=index_id,
        chunking=chunking,
        options=options,
        rebuild=rebuild,
        use_provider_batch=use_provider_batch,
    )
    try:
        # A parse can take an hour, so it holds no lock.
        await pipeline.ensure_parses(request, progress=progress, stop_requested=stop_requested)
        async with lock:
            await tables.prepare(knowledge_base_id, progress)
            # A publish between the two can bring new files; without one this call is free.
            await pipeline.ensure_parses(request, progress=progress, stop_requested=stop_requested)
            report = await pipeline.ingest(
                request, progress=progress, stop_requested=stop_requested
            )
    except RagSdkError as error:
        if is_default_index:
            _last_ingestion_errors_by_knowledge_base[knowledge_base_id] = str(error)
        raise
    if is_default_index:
        _last_ingestion_errors_by_knowledge_base.pop(knowledge_base_id, None)
    return report


def _knowledge_base_info(
    knowledge_base_id: str, collection: VectorCollection | None, settings: Settings
) -> KnowledgeBaseInfo:
    manifest = collection.manifest if collection else None
    upload_manifest = read_upload_manifest(upload_paths(knowledge_base_id, settings))
    origin = origin_of(upload_manifest)
    uploaded = upload_manifest if origin is KnowledgeBaseOrigin.UPLOADED else None
    knowledge_base_root = settings.knowledge_bases_directory / knowledge_base_id
    return KnowledgeBaseInfo(
        id=knowledge_base_id,
        name=upload_manifest.title if upload_manifest else bundle_title(knowledge_base_root),
        description=upload_manifest.description if upload_manifest else None,
        origin=origin,
        ingested=manifest is not None,
        documents=count_concept_files(knowledge_base_root),
        chunks=collection.chunk_count if collection else 0,
        last_ingested_at=manifest.last_ingested_at if manifest else None,
        embedding_model=manifest.embedding_model if manifest else None,
        last_ingestion_error=last_ingestion_error_for(knowledge_base_id),
        created_at=upload_manifest.created_at if upload_manifest else None,
        source_files=tuple(
            KnowledgeBaseSourceFile(
                file_name=document.file_name,
                format=document.format,
                size_bytes=document.size_bytes,
            )
            for document in uploaded.documents
        )
        if uploaded
        else (),
        composer=uploaded.composer if uploaded else None,
        parser=uploaded.parser if uploaded else None,
        parser_model=uploaded.parser_model if uploaded else None,
        text_language=upload_manifest.text_language if upload_manifest else TextLanguage.ENGLISH,
        preloaded=upload_manifest.preloaded if upload_manifest else False,
    )


def text_language_of(knowledge_base_id: str, *, settings: Settings) -> TextLanguage:
    upload_manifest = read_upload_manifest(upload_paths(knowledge_base_id, settings))
    return upload_manifest.text_language if upload_manifest else TextLanguage.ENGLISH


@dataclass(frozen=True, slots=True)
class DefaultIndexReading:
    """Where a knowledge base reads its default index: a named model, else its own default."""

    targets: Sequence[VectorStoreTarget]
    defaults: DefaultIndexes
    requested_embedding_model: str | None
    current_embedding_model: str

    async def collection_of(self, knowledge_base_id: str) -> VectorCollection | None:
        if self.requested_embedding_model is None:
            default_index = await self.defaults.chosen(
                knowledge_base_id,
                self.targets,
                current_embedding_model=self.current_embedding_model,
            )
            if default_index is not None:
                default_target = next(
                    target
                    for target in self.targets
                    if target.connection_id == default_index.vector_store_connection_id
                )
                return await default_target.store.describe_collection(
                    collection_name_for(knowledge_base_id, default_index.embedding_model)
                )
        active_target = next((target for target in self.targets if target.is_active), None)
        if active_target is None:
            return None
        return await active_target.store.describe_collection(
            collection_name_for(
                knowledge_base_id, self.requested_embedding_model or self.current_embedding_model
            )
        )


async def knowledge_base_infos(
    settings: Settings, reading: DefaultIndexReading
) -> list[KnowledgeBaseInfo]:
    return [
        await run_blocking(
            BlockingPool.FILES_AND_CPU,
            _knowledge_base_info,
            knowledge_base_id,
            await reading.collection_of(knowledge_base_id),
            settings,
        )
        for knowledge_base_id in available_knowledge_bases(settings.knowledge_bases_directory)
    ]


async def knowledge_base_status(
    knowledge_base_id: str, settings: Settings, reading: DefaultIndexReading
) -> KnowledgeBaseStatus:
    collection = await reading.collection_of(knowledge_base_id)
    manifest = collection.manifest if collection else None
    info = await run_blocking(
        BlockingPool.FILES_AND_CPU, _knowledge_base_info, knowledge_base_id, collection, settings
    )
    return KnowledgeBaseStatus(
        **info.model_dump(),
        chunker=manifest.chunking.chunker if manifest else None,
        last_report=manifest.last_report if manifest else None,
    )
