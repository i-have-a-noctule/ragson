import asyncio
import threading
from collections.abc import Sequence
from functools import partial
from pathlib import Path

from rag_sdk.chunking.schemas import ChunkingConfig
from rag_sdk.core.errors import RagSdkError
from rag_sdk.core.progress import ProgressListener, ignore_progress
from rag_sdk.core.schemas import DEFAULT_INDEX_ID
from rag_sdk.ingestion.pipeline import IngestionPipeline
from rag_sdk.ingestion.schemas import IngestionReport, IngestionRequest
from rag_sdk.knowledge.base import KnowledgeBaseLoader
from rag_sdk.knowledge.errors import UnknownKnowledgeBaseError
from rag_sdk.knowledge.okf_loader import bundle_title, count_concept_files
from rag_sdk.knowledge.schemas import KnowledgeBaseSource, KnowledgeBundle
from rag_sdk.lexical.schemas import TextLanguage
from rag_sdk.vector_stores.base import VectorStore
from rag_sdk.vector_stores.naming import CollectionNamer
from rag_sdk.vector_stores.schemas import VectorCollection
from rag_server.application.knowledge_base_drafts.storage import (
    origin_of,
    read_upload_manifest,
    upload_paths,
)
from rag_server.application.knowledge_bases.errors import KnowledgeBaseNotIngestedError
from rag_server.application.knowledge_bases.registry import available_knowledge_bases
from rag_server.application.knowledge_bases.schemas import (
    KnowledgeBaseInfo,
    KnowledgeBaseOrigin,
    KnowledgeBaseSourceFile,
    KnowledgeBaseStatus,
)
from rag_server.application.knowledge_bases.tables import KnowledgeBaseTables
from rag_server.config import Settings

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
    knowledge_base_id: str, loader: KnowledgeBaseLoader, settings: Settings
) -> KnowledgeBundle:
    ensure_knowledge_base_exists(knowledge_base_id, settings)
    return loader.load(
        KnowledgeBaseSource(
            knowledge_base_id=knowledge_base_id,
            root=settings.knowledge_bases_directory / knowledge_base_id,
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


def ensure_knowledge_bases_ready(
    knowledge_base_ids: Sequence[str],
    settings: Settings,
    vector_store: VectorStore,
    embedding_model_name: str,
    index_ids: Sequence[str],
) -> None:
    collection_namer = CollectionNamer(embedding_model_name=embedding_model_name)
    for knowledge_base_id in knowledge_base_ids:
        ensure_knowledge_base_exists(knowledge_base_id, settings)
        for index_id in index_ids:
            collection = vector_store.describe_collection(
                collection_namer.collection_for(knowledge_base_id, index_id)
            )
            is_not_ingested = collection is None or collection.manifest is None
            if is_not_ingested:
                raise KnowledgeBaseNotIngestedError(
                    knowledge_base_id=knowledge_base_id, index_id=index_id
                )


async def run_ingestion(
    pipeline: IngestionPipeline,
    knowledge_base_id: str,
    *,
    chunking: ChunkingConfig | None,
    rebuild: bool,
    tables: KnowledgeBaseTables,
    index_id: str = DEFAULT_INDEX_ID,
    progress: ProgressListener = ignore_progress,
    use_provider_batch: bool = False,
    stop_requested: threading.Event | None = None,
) -> IngestionReport:
    is_default_index = index_id == DEFAULT_INDEX_ID
    lock = ingest_lock_for(knowledge_base_id)
    request = IngestionRequest(
        knowledge_base_id=knowledge_base_id,
        index_id=index_id,
        chunking=chunking,
        rebuild=rebuild,
        use_provider_batch=use_provider_batch,
    )
    async with lock:
        try:
            await asyncio.to_thread(tables.prepare, knowledge_base_id, progress)
            report = await asyncio.to_thread(
                partial(pipeline.ingest, request, progress=progress, stop_requested=stop_requested)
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
        text_language=upload_manifest.text_language if upload_manifest else TextLanguage.ENGLISH,
    )


def text_language_of(knowledge_base_id: str, *, settings: Settings) -> TextLanguage:
    upload_manifest = read_upload_manifest(upload_paths(knowledge_base_id, settings))
    return upload_manifest.text_language if upload_manifest else TextLanguage.ENGLISH


def knowledge_base_infos(
    settings: Settings, vector_store: VectorStore, embedding_model_name: str
) -> list[KnowledgeBaseInfo]:
    collection_namer = CollectionNamer(embedding_model_name=embedding_model_name)
    return [
        _knowledge_base_info(
            knowledge_base_id,
            vector_store.describe_collection(collection_namer.collection_for(knowledge_base_id)),
            settings,
        )
        for knowledge_base_id in available_knowledge_bases(settings.knowledge_bases_directory)
    ]


def knowledge_base_status(
    knowledge_base_id: str,
    settings: Settings,
    vector_store: VectorStore,
    embedding_model_name: str,
) -> KnowledgeBaseStatus:
    collection_namer = CollectionNamer(embedding_model_name=embedding_model_name)
    collection = vector_store.describe_collection(
        collection_namer.collection_for(knowledge_base_id)
    )
    manifest = collection.manifest if collection else None
    return KnowledgeBaseStatus(
        **_knowledge_base_info(knowledge_base_id, collection, settings).model_dump(),
        chunker=manifest.chunking.chunker if manifest else None,
        last_report=manifest.last_report if manifest else None,
    )
