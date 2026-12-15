from collections.abc import Callable
from datetime import UTC, datetime
from functools import partial

from pydantic import ValidationError

from ragson_sdk.authoring.schemas import BundleComposerName
from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.schemas import ConversionRequest, ConversionResult, SourceDocument
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.cancellation import finish_before_cancel
from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.core.progress import ignore_progress
from ragson_sdk.tracing.base import TracingRuntime
from ragson_server.application.knowledge_base_drafts.errors import KnowledgeBaseDraftError
from ragson_server.application.knowledge_base_drafts.organisers import (
    ORGANISER_UNAVAILABLE_ERRORS,
    ComposerModels,
    OrganiserModelResolver,
)
from ragson_server.application.knowledge_base_drafts.pipeline import (
    compose_bundle,
    convert_documents,
    with_asset_paths,
)
from ragson_server.application.knowledge_base_drafts.publishing import publish_draft_files
from ragson_server.application.knowledge_base_drafts.schemas import (
    DraftMode,
    DraftOrganiser,
    DraftSources,
    KnowledgeBaseDraft,
    KnowledgeBaseUploadPaths,
    UploadManifest,
)
from ragson_server.application.knowledge_base_drafts.storage import (
    read_upload_manifest,
    remove_directory,
    upload_paths,
)
from ragson_server.application.knowledge_bases.registry import available_knowledge_bases
from ragson_server.application.knowledge_bases.service import ingest_lock_for
from ragson_server.config import Settings
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

LEGACY_MIGRATION_ERRORS = (RagSdkError, KnowledgeBaseDraftError, OSError, ValidationError)
FALLBACK_COMPOSER = BundleComposerName.HYBRID_TOPIC


def _has_legacy_files(paths: KnowledgeBaseUploadPaths) -> bool:
    return (
        paths.legacy_originals.is_dir()
        or paths.converted.is_dir()
        or paths.tables_database.is_file()
    )


def is_legacy_uploaded(
    paths: KnowledgeBaseUploadPaths, manifest: UploadManifest | None, settings: Settings
) -> bool:
    """An uploaded knowledge base whose bundle still holds split concepts, not its originals.

    A manifest that names asset paths missing from the bundle counts too: a publish that stopped
    after the manifest and before the swap of the bundle.
    """
    is_uploaded = manifest is not None and manifest.source == "documents"
    if manifest is None or not is_uploaded or not paths.legacy_originals.is_dir():
        return False
    bundle_root = settings.knowledge_bases_directory / manifest.knowledge_base_id
    return any(
        document.asset_path is None or not (bundle_root / document.asset_path).is_file()
        for document in manifest.documents
    )


async def _composer_and_models(
    stored: DraftOrganiser, knowledge_base_id: str, organisers: OrganiserModelResolver
) -> tuple[BundleComposerName, ComposerModels]:
    try:
        return stored.composer, await organisers.models_for(stored)
    except ORGANISER_UNAVAILABLE_ERRORS as error:
        # A boot must not stop on a provider outage: the local organiser needs no model.
        logger.warning(
            "legacy_knowledge_base_rebuilt_without_agent",
            knowledge_base_id=knowledge_base_id,
            composer=stored.composer.value,
            error=str(error),
        )
        return FALLBACK_COMPOSER, await organisers.models_for(
            DraftOrganiser(composer=FALLBACK_COMPOSER)
        )


async def _convert(converter: DocumentConverter, document: SourceDocument) -> ConversionResult:
    return await converter.convert(ConversionRequest(document=document))


async def rebuild_legacy_knowledge_base(
    manifest: UploadManifest,
    *,
    settings: Settings,
    converter: DocumentConverter,
    organisers: OrganiserModelResolver,
    tracing: TracingRuntime,
) -> None:
    knowledge_base_id = manifest.knowledge_base_id
    paths = upload_paths(knowledge_base_id, settings)
    await run_blocking(BlockingPool.FILES_AND_CPU, remove_directory, paths.draft)
    stored = DraftOrganiser(
        composer=manifest.composer or FALLBACK_COMPOSER,
        embedding_model=manifest.embedding_model,
        language_model=manifest.language_model,
    )
    composer_name, models = await _composer_and_models(stored, knowledge_base_id, organisers)
    draft = KnowledgeBaseDraft(
        knowledge_base_id=knowledge_base_id,
        title=manifest.title,
        mode=DraftMode.ADD_DOCUMENTS,
        composer=stored.composer,
        embedding_model=stored.embedding_model,
        language_model=stored.language_model,
        started_at=datetime.now(UTC),
    )
    conversions, outcomes = await convert_documents(
        partial(_convert, converter),
        paths,
        DraftSources(existing=manifest.documents, new=()),
        settings.knowledge_bases_directory / knowledge_base_id,
        ignore_progress,
    )
    composition, tree = await compose_bundle(
        draft,
        paths,
        conversions,
        manifest.log,
        composer_name=composer_name,
        models=models,
        settings=settings,
        tracing=tracing,
        progress=ignore_progress,
    )
    draft.files = with_asset_paths(outcomes, composition)
    draft.log = list(composition.bundle.log)
    draft.tree = tree
    await finish_before_cancel(
        run_blocking(BlockingPool.FILES_AND_CPU, publish_draft_files, draft, settings)
    )


async def migrate_legacy_knowledge_bases(
    *,
    settings: Settings,
    converter_of: Callable[[], DocumentConverter],
    organisers: OrganiserModelResolver,
    tracing: TracingRuntime,
) -> frozenset[str]:
    """Rebuild each uploaded knowledge base still in the layout before CER-88; return their ids.

    One failure leaves that knowledge base as it is and the others continue. Each rebuild holds
    the ingest lock of its knowledge base, so no index build reads the bundle while it swaps.
    """
    rebuilt: set[str] = set()
    for knowledge_base_id in available_knowledge_bases(settings.knowledge_bases_directory):
        async with ingest_lock_for(knowledge_base_id):
            is_rebuilt = await _migrate_knowledge_base(
                knowledge_base_id,
                settings=settings,
                converter_of=converter_of,
                organisers=organisers,
                tracing=tracing,
            )
        if is_rebuilt:
            rebuilt.add(knowledge_base_id)
    return frozenset(rebuilt)


async def _migrate_knowledge_base(
    knowledge_base_id: str,
    *,
    settings: Settings,
    converter_of: Callable[[], DocumentConverter],
    organisers: OrganiserModelResolver,
    tracing: TracingRuntime,
) -> bool:
    paths = upload_paths(knowledge_base_id, settings)
    try:
        manifest = read_upload_manifest(paths)
        if manifest is None or not is_legacy_uploaded(paths, manifest, settings):
            await run_blocking(
                BlockingPool.FILES_AND_CPU, _remove_leftover_legacy_files, paths, manifest
            )
            return False
        await rebuild_legacy_knowledge_base(
            manifest,
            settings=settings,
            converter=await run_blocking(BlockingPool.FILES_AND_CPU, converter_of),
            organisers=organisers,
            tracing=tracing,
        )
    except LEGACY_MIGRATION_ERRORS:
        logger.exception(
            "legacy_knowledge_base_migration_failed", knowledge_base_id=knowledge_base_id
        )
        await run_blocking(BlockingPool.FILES_AND_CPU, remove_directory, paths.draft)
        return False
    logger.info("legacy_knowledge_base_rebuilt", knowledge_base_id=knowledge_base_id)
    return True


def _remove_leftover_legacy_files(
    paths: KnowledgeBaseUploadPaths, manifest: UploadManifest | None
) -> None:
    is_migrated_upload = (
        manifest is not None
        and manifest.source == "documents"
        and all(document.asset_path is not None for document in manifest.documents)
    )
    if not is_migrated_upload or not _has_legacy_files(paths):
        return
    remove_directory(paths.legacy_originals)
    remove_directory(paths.converted)
    paths.tables_database.unlink(missing_ok=True)
