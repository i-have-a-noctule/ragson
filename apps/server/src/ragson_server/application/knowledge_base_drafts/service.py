import asyncio
from collections.abc import Sequence
from datetime import UTC, datetime
from functools import partial
from pathlib import Path

from ragson_sdk.authoring.schemas import (
    BundleComposerName,
    ComposedLogEntry,
    ValidationSeverity,
)
from ragson_sdk.authoring.validation import BundleValidator
from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.errors import UnreadablePdfError, UnsupportedDocumentFormatError
from ragson_sdk.conversion.formats import detect_document_format
from ragson_sdk.conversion.page_counting import PdfPages, page_count_of
from ragson_sdk.conversion.schemas import (
    ConversionRequest,
    ConversionResult,
    DocumentFormat,
    SourceDocument,
)
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.cancellation import finish_before_cancel
from ragson_sdk.core.errors import RagSdkError
from ragson_sdk.core.progress import ProgressUpdate
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.graph_stores.errors import GraphStoreOperationError
from ragson_sdk.ingestion.index_options import IndexOptions
from ragson_sdk.knowledge.errors import UnknownKnowledgeBaseError
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.naming import collection_name_prefix_for
from ragson_server.application.document_parses.schemas import FilePages
from ragson_server.application.document_parses.service import (
    DocumentParses,
    knowledge_base_parses_path,
)
from ragson_server.application.entity_graphs.service import EntityGraphs
from ragson_server.application.indexes.registry import IndexBuildRegistry
from ragson_server.application.indexes.stores import VectorStoreTarget
from ragson_server.application.knowledge_base_drafts.bundle_files import (
    original_file,
    read_bundle_file,
)
from ragson_server.application.knowledge_base_drafts.bundle_import import (
    prepare_imported_bundle,
    store_bundle_uploads,
)
from ragson_server.application.knowledge_base_drafts.bundle_tree import bundle_tree
from ragson_server.application.knowledge_base_drafts.errors import (
    BuiltInKnowledgeBaseError,
    DraftInProgressError,
    DraftNotReadyError,
    EmptyUploadError,
    ImportedKnowledgeBaseError,
    KnowledgeBaseBusyError,
    KnowledgeBaseDraftError,
    KnowledgeBaseExistsError,
    UnknownDraftError,
    UnknownDraftFileError,
    UnsupportedUploadError,
    UploadLimitExceededError,
)
from ragson_server.application.knowledge_base_drafts.organisers import (
    ComposerModels,
    OrganiserModelResolver,
)
from ragson_server.application.knowledge_base_drafts.parse_cache import ensure_parses
from ragson_server.application.knowledge_base_drafts.pipeline import (
    compose_bundle,
    convert_documents,
    duplicate_findings,
    validate_bundle,
    with_asset_paths,
    write_okflint_manifest,
)
from ragson_server.application.knowledge_base_drafts.publishing import (
    publish_draft_files,
    recover_interrupted_publishes,
)
from ragson_server.application.knowledge_base_drafts.registry import KnowledgeBaseDraftRegistry
from ragson_server.application.knowledge_base_drafts.schemas import (
    ACTIVE_DRAFT_STATUSES,
    BUNDLE_SOURCES,
    DraftFileContent,
    DraftMode,
    DraftOrganiser,
    DraftSources,
    DraftStatus,
    KnowledgeBaseDraft,
    KnowledgeBaseUploadPaths,
    UploadedDocument,
    UploadedFileStream,
    UploadManifest,
)
from ragson_server.application.knowledge_base_drafts.storage import (
    PER_FILE_LIMIT,
    ensure_valid_knowledge_base_id,
    read_upload_manifest,
    remove_directory,
    sanitize_file_name,
    store_upload,
    upload_paths,
    write_upload_manifest,
)
from ragson_server.application.knowledge_bases.registry import available_knowledge_bases
from ragson_server.application.knowledge_bases.schemas import KnowledgeBaseDetails
from ragson_server.application.knowledge_bases.service import (
    forget_knowledge_base_state,
    ingest_lock_for,
)
from ragson_server.application.knowledge_bases.tables import knowledge_base_tables_path
from ragson_server.application.providers.role_schemas import ProviderSelection
from ragson_server.application.testsets.schemas import KnowledgeBaseAssignment
from ragson_server.application.testsets.service import TestsetService
from ragson_server.config import Settings
from ragson_server.infrastructure.app_database.schemas import TestsetSummaryQuery
from ragson_server.infrastructure.catalogs.document_parser_catalog import DOCUMENT_PARSER_CATALOG
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

UNEXPECTED_DRAFT_FAILURE = "draft processing stopped by an unexpected error; see server logs"
UNEXPECTED_PUBLISH_FAILURE = "publishing stopped by an unexpected error; see server logs"
DRAFT_PROCESSING_ERRORS = (RagSdkError, KnowledgeBaseDraftError, OSError)
FILE_COUNT_LIMIT = "file count"


def _asset_count(draft: KnowledgeBaseDraft) -> int:
    return sum(entry.kind in ("asset", "concept") for entry in draft.tree)


# Called from a pool thread too, so the update replaces the whole frozen value in one assignment.
def _record_draft_progress(draft: KnowledgeBaseDraft, update: ProgressUpdate) -> None:
    draft.progress = update


class KnowledgeBaseDraftService:
    def __init__(
        self,
        *,
        settings: Settings,
        registry: KnowledgeBaseDraftRegistry,
        converter: DocumentConverter,
        parses: DocumentParses,
        pdf_pages: PdfPages,
        validators: Sequence[BundleValidator],
        organisers: OrganiserModelResolver,
        tracing: TracingRuntime,
    ) -> None:
        self._settings = settings
        self._registry = registry
        self._converter = converter
        self._parses = parses
        self._pdf_pages = pdf_pages
        self._validators = tuple(validators)
        self._organisers = organisers
        self._tracing = tracing

    def get_draft(self, knowledge_base_id: str) -> KnowledgeBaseDraft:
        draft = self._registry.get(knowledge_base_id)
        if draft is None:
            raise UnknownDraftError(knowledge_base_id=knowledge_base_id)
        return draft

    async def start_draft(
        self,
        knowledge_base_id: str,
        *,
        title: str | None,
        uploads: Sequence[UploadedFileStream],
        composer: BundleComposerName | None = None,
        language_model: ProviderSelection | None = None,
        parser_options: IndexOptions = IndexOptions(),
    ) -> KnowledgeBaseDraft:
        paths = upload_paths(knowledge_base_id, self._settings)
        manifest = read_upload_manifest(paths)
        if manifest is not None:
            parser_options = IndexOptions(
                parser=manifest.parser, parser_model=manifest.parser_model
            )
        self._ensure_can_receive_documents(knowledge_base_id, manifest)
        formats = self._upload_formats(uploads)
        with self._registry.reserved(knowledge_base_id):
            organiser = await self._organiser(manifest, composer, language_model)
            models = await self._organisers.models_for(organiser)
            draft = KnowledgeBaseDraft(
                knowledge_base_id=knowledge_base_id,
                title=manifest.title if manifest else (title or "").strip() or knowledge_base_id,
                mode=DraftMode.ADD_DOCUMENTS if manifest else DraftMode.CREATE,
                composer=organiser.composer,
                parser=parser_options.parser,
                parser_model=parser_options.parser_model,
                embedding_model=organiser.embedding_model,
                language_model=organiser.language_model,
                started_at=datetime.now(UTC),
            )
            await run_blocking(BlockingPool.FILES_AND_CPU, remove_directory, paths.draft)
            self._registry.register(draft)
            uploads_are_stored = False
            try:
                new_documents = await self._store_uploads(paths, uploads, formats, manifest)
                uploads_are_stored = True
            finally:
                if not uploads_are_stored:
                    self._registry.forget(knowledge_base_id)
                    await self._remove_draft_files(paths, manifest)
            sources = DraftSources(
                existing=manifest.documents if manifest else (), new=new_documents
            )
            previous_log = manifest.log if manifest else ()
            self._registry.track(
                draft,
                self._run_draft(draft, paths, sources, previous_log, organiser.composer, models),
            )
            logger.info(
                "knowledge_base_draft_started",
                knowledge_base_id=knowledge_base_id,
                mode=draft.mode.value,
                composer=organiser.composer.value,
                files=len(new_documents),
            )
            return draft

    async def count_upload_pages(self, uploads: Sequence[UploadedFileStream]) -> list[FilePages]:
        """The pages of files that are not uploaded yet. It stores nothing."""
        counted: list[FilePages] = []
        for upload, document_format in zip(uploads, self._upload_formats(uploads), strict=True):
            content = await upload.read(self._settings.upload_max_file_bytes + 1)
            if len(content) > self._settings.upload_max_file_bytes:
                raise UploadLimitExceededError(
                    limit_name=PER_FILE_LIMIT,
                    limit=self._settings.upload_max_file_bytes,
                    actual=len(content),
                )
            try:
                pages = await page_count_of(content, document_format, self._pdf_pages)
            except UnreadablePdfError:
                pages = 1
            counted.append(
                FilePages(file_name=upload.filename or "", format=document_format, pages=pages)
            )
        return counted

    async def start_import(
        self,
        knowledge_base_id: str,
        *,
        title: str | None,
        uploads: Sequence[UploadedFileStream],
        relative_paths: Sequence[str],
    ) -> KnowledgeBaseDraft:
        paths = upload_paths(knowledge_base_id, self._settings)
        on_disk_ids = available_knowledge_bases(self._settings.knowledge_bases_directory)
        if read_upload_manifest(paths) is not None or knowledge_base_id in on_disk_ids:
            raise KnowledgeBaseExistsError(knowledge_base_id=knowledge_base_id)
        self._ensure_can_receive_documents(knowledge_base_id, None)
        with self._registry.reserved(knowledge_base_id):
            draft = KnowledgeBaseDraft(
                knowledge_base_id=knowledge_base_id,
                title=(title or "").strip() or knowledge_base_id,
                mode=DraftMode.IMPORT_BUNDLE,
                composer=None,
                started_at=datetime.now(UTC),
            )
            await run_blocking(BlockingPool.FILES_AND_CPU, remove_directory, paths.draft)
            self._registry.register(draft)
            uploads_are_stored = False
            try:
                draft.ignored_files = await store_bundle_uploads(
                    uploads, relative_paths, paths, self._settings
                )
                uploads_are_stored = True
            finally:
                if not uploads_are_stored:
                    self._registry.forget(knowledge_base_id)
                    await self._remove_draft_files(paths, None)
            self._registry.track(draft, self._run_import(draft, paths))
            logger.info(
                "knowledge_base_import_started",
                knowledge_base_id=knowledge_base_id,
                files=len(uploads),
            )
            return draft

    def read_draft_file(self, knowledge_base_id: str, file_path: str) -> DraftFileContent:
        self.get_draft(knowledge_base_id)
        bundle_root = upload_paths(knowledge_base_id, self._settings).draft_bundle
        file_content = read_bundle_file(bundle_root, file_path)
        if file_content is None:
            raise UnknownDraftFileError(knowledge_base_id=knowledge_base_id, file_path=file_path)
        return file_content

    def draft_original(self, knowledge_base_id: str, file_path: str) -> Path:
        self.get_draft(knowledge_base_id)
        return original_file(
            upload_paths(knowledge_base_id, self._settings).draft_bundle, file_path
        )

    async def publish_draft(
        self, knowledge_base_id: str, *, reindex_lock: asyncio.Lock
    ) -> KnowledgeBaseDraft:
        draft = self.get_draft(knowledge_base_id)
        if draft.status is not DraftStatus.READY:
            raise DraftNotReadyError(knowledge_base_id=knowledge_base_id, status=draft.status.value)
        if self._registry.is_active(knowledge_base_id):
            raise DraftInProgressError(knowledge_base_id=knowledge_base_id)
        if draft.mode is not DraftMode.ADD_DOCUMENTS:
            ensure_valid_knowledge_base_id(knowledge_base_id, self._reserved_knowledge_base_ids())
        draft.status = DraftStatus.PUBLISHING
        try:
            async with reindex_lock, ingest_lock_for(knowledge_base_id):
                await finish_before_cancel(
                    run_blocking(
                        BlockingPool.FILES_AND_CPU, publish_draft_files, draft, self._settings
                    )
                )
            draft.status = DraftStatus.PUBLISHED
            self._registry.forget(knowledge_base_id)
            logger.info(
                "knowledge_base_published",
                knowledge_base_id=knowledge_base_id,
                mode=draft.mode.value,
                assets=_asset_count(draft),
            )
        finally:
            if draft.status is DraftStatus.PUBLISHING:
                draft.status = DraftStatus.FAILED
                draft.error = UNEXPECTED_PUBLISH_FAILURE
            draft.finished_at = datetime.now(UTC)
        return draft

    async def discard_draft(self, knowledge_base_id: str) -> None:
        self.get_draft(knowledge_base_id)
        if self._registry.is_active(knowledge_base_id):
            raise DraftInProgressError(knowledge_base_id=knowledge_base_id)
        paths = upload_paths(knowledge_base_id, self._settings)
        with self._registry.reserved(knowledge_base_id):
            await self._remove_draft_files(paths, read_upload_manifest(paths))
            self._registry.forget(knowledge_base_id)
        logger.info("knowledge_base_draft_discarded", knowledge_base_id=knowledge_base_id)

    def update_details(self, knowledge_base_id: str, details: KnowledgeBaseDetails) -> None:
        paths = upload_paths(knowledge_base_id, self._settings)
        manifest = self._uploaded_manifest(knowledge_base_id)
        write_upload_manifest(
            paths,
            manifest.model_copy(
                update={
                    "title": details.name,
                    "description": details.description,
                    "text_language": details.text_language or manifest.text_language,
                    "updated_at": datetime.now(UTC),
                }
            ),
        )
        logger.info("knowledge_base_details_updated", knowledge_base_id=knowledge_base_id)

    async def delete_knowledge_base(
        self,
        knowledge_base_id: str,
        *,
        vector_store_targets: Sequence[VectorStoreTarget],
        graph_store: GraphStore | None,
        lexical_store: LexicalStore,
        entity_graphs: EntityGraphs,
        index_builds: IndexBuildRegistry,
        testset_service: TestsetService,
        reindex_lock: asyncio.Lock,
    ) -> None:
        self._uploaded_manifest(knowledge_base_id)
        self._ensure_not_busy(knowledge_base_id, index_builds, entity_graphs)
        async with reindex_lock, ingest_lock_for(knowledge_base_id):
            self._ensure_not_busy(knowledge_base_id, index_builds, entity_graphs)
            with entity_graphs.index_change(knowledge_base_id):
                await self._delete_stored_data(
                    knowledge_base_id,
                    vector_store_targets,
                    graph_store,
                    lexical_store,
                    entity_graphs,
                    testset_service,
                )
        index_builds.forget_knowledge_base(knowledge_base_id)
        self._registry.forget(knowledge_base_id)
        forget_knowledge_base_state(knowledge_base_id)
        logger.info("knowledge_base_deleted", knowledge_base_id=knowledge_base_id)

    async def _organiser(
        self,
        manifest: UploadManifest | None,
        composer: BundleComposerName | None,
        language_model: ProviderSelection | None,
    ) -> DraftOrganiser:
        if manifest is None:
            return await self._organisers.resolved_organiser(
                composer or self._settings.default_bundle_composer, language_model
            )
        return DraftOrganiser(
            composer=manifest.composer or self._settings.default_bundle_composer,
            embedding_model=manifest.embedding_model,
            language_model=manifest.language_model,
        )

    def _ensure_can_receive_documents(
        self, knowledge_base_id: str, manifest: UploadManifest | None
    ) -> None:
        if manifest is not None and manifest.source in BUNDLE_SOURCES:
            raise ImportedKnowledgeBaseError(knowledge_base_id=knowledge_base_id)
        on_disk_ids = available_knowledge_bases(self._settings.knowledge_bases_directory)
        if manifest is None and knowledge_base_id in on_disk_ids:
            raise BuiltInKnowledgeBaseError(knowledge_base_id=knowledge_base_id)
        if manifest is None:
            ensure_valid_knowledge_base_id(knowledge_base_id, self._reserved_knowledge_base_ids())
        if self._registry.is_active(knowledge_base_id):
            raise DraftInProgressError(knowledge_base_id=knowledge_base_id)

    def _reserved_knowledge_base_ids(self) -> list[str]:
        on_disk_ids = available_knowledge_bases(self._settings.knowledge_bases_directory)
        return sorted({*on_disk_ids, *self._registry.knowledge_base_ids()})

    def _ensure_not_busy(
        self,
        knowledge_base_id: str,
        index_builds: IndexBuildRegistry,
        entity_graphs: EntityGraphs,
    ) -> None:
        if self._registry.is_active(knowledge_base_id):
            raise KnowledgeBaseBusyError(
                knowledge_base_id=knowledge_base_id, reason="a draft is being processed"
            )
        if index_builds.is_building_any(knowledge_base_id):
            raise KnowledgeBaseBusyError(
                knowledge_base_id=knowledge_base_id, reason="an index is still building"
            )
        if entity_graphs.is_building(knowledge_base_id):
            raise KnowledgeBaseBusyError(
                knowledge_base_id=knowledge_base_id, reason="an entity graph is still building"
            )

    def _uploaded_manifest(self, knowledge_base_id: str) -> UploadManifest:
        manifest = read_upload_manifest(upload_paths(knowledge_base_id, self._settings))
        if manifest is not None:
            return manifest
        on_disk_ids = available_knowledge_bases(self._settings.knowledge_bases_directory)
        if knowledge_base_id not in on_disk_ids:
            raise UnknownKnowledgeBaseError(knowledge_base_id=knowledge_base_id)
        raise BuiltInKnowledgeBaseError(knowledge_base_id=knowledge_base_id)

    def _upload_formats(self, uploads: Sequence[UploadedFileStream]) -> list[DocumentFormat]:
        if not uploads:
            raise EmptyUploadError
        if len(uploads) > self._settings.upload_max_files:
            raise UploadLimitExceededError(
                limit_name=FILE_COUNT_LIMIT,
                limit=self._settings.upload_max_files,
                actual=len(uploads),
            )
        formats: list[DocumentFormat] = []
        for upload in uploads:
            file_name = upload.filename or ""
            try:
                formats.append(detect_document_format(file_name))
            except UnsupportedDocumentFormatError as error:
                raise UnsupportedUploadError(file_name=file_name) from error
        return formats

    async def _store_uploads(
        self,
        paths: KnowledgeBaseUploadPaths,
        uploads: Sequence[UploadedFileStream],
        formats: Sequence[DocumentFormat],
        manifest: UploadManifest | None,
    ) -> tuple[UploadedDocument, ...]:
        taken_names = [document.file_name for document in manifest.documents] if manifest else []
        remaining_total_bytes = self._settings.upload_max_total_bytes
        stored_documents: list[UploadedDocument] = []
        for upload, document_format in zip(uploads, formats, strict=True):
            file_name = sanitize_file_name(upload.filename or "", taken_names)
            stored = await store_upload(
                upload,
                paths.draft_originals / file_name,
                max_file_bytes=self._settings.upload_max_file_bytes,
                remaining_total_bytes=remaining_total_bytes,
            )
            remaining_total_bytes -= stored.size_bytes
            taken_names.append(file_name)
            stored_documents.append(
                UploadedDocument(
                    file_name=file_name,
                    format=document_format,
                    sha256=stored.sha256,
                    size_bytes=stored.size_bytes,
                )
            )
        return tuple(stored_documents)

    async def _remove_draft_files(
        self, paths: KnowledgeBaseUploadPaths, manifest: UploadManifest | None
    ) -> None:
        unused_directory = paths.draft if manifest else paths.root
        await run_blocking(BlockingPool.FILES_AND_CPU, remove_directory, unused_directory)

    async def _run_draft(
        self,
        draft: KnowledgeBaseDraft,
        paths: KnowledgeBaseUploadPaths,
        sources: DraftSources,
        previous_log: tuple[ComposedLogEntry, ...],
        composer: BundleComposerName,
        models: ComposerModels,
    ) -> None:
        listener = partial(_record_draft_progress, draft)
        try:
            draft.status = DraftStatus.CONVERTING
            conversions, outcomes = await convert_documents(
                partial(self._converted, draft),
                paths,
                sources,
                self._settings.knowledge_bases_directory / draft.knowledge_base_id,
                listener,
            )
            draft.files = outcomes
            draft.status = DraftStatus.COMPOSING
            composition, tree = await compose_bundle(
                draft,
                paths,
                conversions,
                previous_log,
                composer_name=composer,
                models=models,
                settings=self._settings,
                tracing=self._tracing,
                progress=listener,
            )
            draft.files = with_asset_paths(draft.files, composition)
            draft.layout = composition.layout
            draft.usage = composition.usage
            draft.log = list(composition.bundle.log)
            draft.tree = tree
            draft.status = DraftStatus.VALIDATING
            findings, validators_run = await run_blocking(
                BlockingPool.LONG_JOB, validate_bundle, self._validators, paths, listener
            )
            draft.findings = [*duplicate_findings(composition.duplicates), *findings]
            draft.validators_run = validators_run
            self._settle_validation(draft)
        except DRAFT_PROCESSING_ERRORS as error:
            draft.status = DraftStatus.FAILED
            draft.error = str(error)
            logger.exception(
                "knowledge_base_draft_failed", knowledge_base_id=draft.knowledge_base_id
            )
        finally:
            # An unexpected error must still settle the draft, or it blocks new uploads with 409.
            if draft.status in ACTIVE_DRAFT_STATUSES:
                draft.status = DraftStatus.FAILED
                draft.error = draft.error or UNEXPECTED_DRAFT_FAILURE
            draft.progress = None
            draft.finished_at = datetime.now(UTC)

    async def _converted(
        self, draft: KnowledgeBaseDraft, document: SourceDocument
    ) -> ConversionResult:
        options = IndexOptions(parser=draft.parser, parser_model=draft.parser_model)
        reads_with_parser = (
            options.parser is not None
            and document.format in DOCUMENT_PARSER_CATALOG[options.parser].formats
        )
        if reads_with_parser:
            return await self._parses.parsed(draft.knowledge_base_id, options, document)
        return await self._converter.convert(ConversionRequest(document=document))

    async def _run_import(self, draft: KnowledgeBaseDraft, paths: KnowledgeBaseUploadPaths) -> None:
        try:
            draft.status = DraftStatus.VALIDATING
            unpacked_ignored = await run_blocking(
                BlockingPool.LONG_JOB, prepare_imported_bundle, paths, self._settings
            )
            draft.ignored_files = [*draft.ignored_files, *unpacked_ignored]
            await ensure_parses(paths.draft_bundle, self._converter)
            write_okflint_manifest(paths)
            findings, validators_run = await run_blocking(
                BlockingPool.LONG_JOB,
                validate_bundle,
                self._validators,
                paths,
                partial(_record_draft_progress, draft),
            )
            draft.findings = findings
            draft.validators_run = validators_run
            if not any(finding.severity is ValidationSeverity.ERROR for finding in findings):
                draft.tree = await run_blocking(
                    BlockingPool.FILES_AND_CPU,
                    bundle_tree,
                    draft.knowledge_base_id,
                    paths.draft_bundle,
                )
            self._settle_validation(draft)
        except DRAFT_PROCESSING_ERRORS as error:
            draft.status = DraftStatus.FAILED
            draft.error = str(error)
            logger.exception(
                "knowledge_base_import_failed", knowledge_base_id=draft.knowledge_base_id
            )
        finally:
            if draft.status in ACTIVE_DRAFT_STATUSES:
                draft.status = DraftStatus.FAILED
                draft.error = draft.error or UNEXPECTED_DRAFT_FAILURE
            draft.progress = None
            draft.finished_at = datetime.now(UTC)

    def _settle_validation(self, draft: KnowledgeBaseDraft) -> None:
        error_count = sum(
            finding.severity is ValidationSeverity.ERROR for finding in draft.findings
        )
        if error_count:
            draft.status = DraftStatus.FAILED
            draft.error = f"OKF validation failed: {error_count} errors"
            logger.warning(
                "knowledge_base_draft_failed",
                knowledge_base_id=draft.knowledge_base_id,
                validation_errors=error_count,
            )
            return
        draft.status = DraftStatus.READY
        logger.info(
            "knowledge_base_draft_ready",
            knowledge_base_id=draft.knowledge_base_id,
            layout=draft.layout,
            assets=_asset_count(draft),
            warnings=len(draft.findings),
        )

    async def _delete_stored_data(
        self,
        knowledge_base_id: str,
        vector_store_targets: Sequence[VectorStoreTarget],
        graph_store: GraphStore | None,
        lexical_store: LexicalStore,
        entity_graphs: EntityGraphs,
        testset_service: TestsetService,
    ) -> None:
        collection_prefix = f"{collection_name_prefix_for(knowledge_base_id)}_"
        await entity_graphs.delete_knowledge_base(knowledge_base_id, vector_store_targets)
        for target in vector_store_targets:
            for collection in await target.store.list_collections():
                if collection.startswith(collection_prefix):
                    await target.store.delete_collection(collection)
        for collection in await lexical_store.list_collections():
            if collection.startswith(collection_prefix):
                await lexical_store.delete_collection(collection)
        if graph_store is not None:
            await self._delete_graph(knowledge_base_id, graph_store)
        await self._unassign_testsets(knowledge_base_id, testset_service)
        await run_blocking(BlockingPool.FILES_AND_CPU, self._delete_files, knowledge_base_id)

    def _delete_files(self, knowledge_base_id: str) -> None:
        remove_directory(self._settings.knowledge_bases_directory / knowledge_base_id)
        remove_directory(upload_paths(knowledge_base_id, self._settings).root)
        knowledge_base_tables_path(self._settings, knowledge_base_id).unlink(missing_ok=True)
        remove_directory(knowledge_base_parses_path(self._settings, knowledge_base_id))

    async def _delete_graph(self, knowledge_base_id: str, graph_store: GraphStore) -> None:
        try:
            await graph_store.delete_knowledge_base(knowledge_base_id)
        except GraphStoreOperationError as error:
            # Bootstrap prunes graph data of knowledge bases missing on disk, so cleanup can wait.
            logger.warning(
                "knowledge_base_graph_cleanup_deferred",
                knowledge_base_id=knowledge_base_id,
                error=str(error),
            )

    async def _unassign_testsets(
        self, knowledge_base_id: str, testset_service: TestsetService
    ) -> None:
        query = TestsetSummaryQuery(knowledge_base_id=knowledge_base_id)
        while assigned_testsets := await testset_service.list_testsets(query):
            for testset in assigned_testsets:
                remaining_ids = tuple(
                    assigned_id
                    for assigned_id in testset.knowledge_base_ids
                    if assigned_id != knowledge_base_id
                )
                await testset_service.assign_knowledge_bases(
                    testset.testset_id, KnowledgeBaseAssignment(knowledge_base_ids=remaining_ids)
                )


# A discarded draft keeps its parses until the next start, so a second try does not pay again.
def _discard_parses_of_unpublished_knowledge_bases(settings: Settings) -> None:
    published = set(available_knowledge_bases(settings.knowledge_bases_directory))
    # No knowledge base at all can be a wrong folder setting, and the parses may have cost money.
    if not published or not settings.document_parses_directory.is_dir():
        return
    for parses in sorted(settings.document_parses_directory.iterdir()):
        if parses.name not in published:
            remove_directory(parses)


def discard_stale_drafts(settings: Settings) -> None:
    uploads_directory = settings.knowledge_base_uploads_directory
    if uploads_directory.is_dir():
        for upload_root in sorted(uploads_directory.iterdir()):
            paths = KnowledgeBaseUploadPaths(root=upload_root)
            remove_directory(paths.draft)
            if not paths.manifest.is_file():
                remove_directory(upload_root)
    recover_interrupted_publishes(settings)
    _discard_parses_of_unpublished_knowledge_bases(settings)
    logger.info("stale_knowledge_base_drafts_discarded")
