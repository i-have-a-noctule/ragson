import asyncio
from collections import Counter, defaultdict
from collections.abc import Sequence
from datetime import UTC, datetime
from functools import partial

from rag_sdk.authoring.bundle_assembly import UPLOAD_RESOURCE_SCHEME
from rag_sdk.authoring.schemas import (
    BundleComposerName,
    ComposedConcept,
    ComposedLogEntry,
    FormatRoutedComposition,
    TabularStrategy,
    ValidationSeverity,
)
from rag_sdk.authoring.validation import BundleValidator
from rag_sdk.conversion.base import DocumentConverter
from rag_sdk.conversion.errors import UnsupportedDocumentFormatError
from rag_sdk.conversion.formats import detect_document_format
from rag_sdk.conversion.schemas import DocumentFormat
from rag_sdk.core.errors import RagSdkError
from rag_sdk.core.progress import ProgressUpdate
from rag_sdk.graph_stores.base import GraphStore
from rag_sdk.graph_stores.errors import GraphStoreOperationError
from rag_sdk.knowledge.errors import UnknownKnowledgeBaseError
from rag_sdk.lexical_stores.base import LexicalStore
from rag_sdk.tracing.base import TracingRuntime
from rag_sdk.vector_stores.base import VectorStore
from rag_sdk.vector_stores.naming import collection_name_prefix_for
from rag_server.application.indexes.registry import IndexBuildRegistry
from rag_server.application.knowledge_base_drafts.bundle_import import (
    imported_bundle_tree,
    prepare_imported_bundle,
    store_bundle_uploads,
)
from rag_server.application.knowledge_base_drafts.errors import (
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
from rag_server.application.knowledge_base_drafts.organisers import (
    ComposerModels,
    OrganiserModelResolver,
)
from rag_server.application.knowledge_base_drafts.pipeline import (
    compose_bundle,
    convert_documents,
    validate_bundle,
    write_okflint_manifest,
)
from rag_server.application.knowledge_base_drafts.publishing import (
    publish_draft_files,
    recover_interrupted_publishes,
    resolved_tabular_strategy,
)
from rag_server.application.knowledge_base_drafts.registry import KnowledgeBaseDraftRegistry
from rag_server.application.knowledge_base_drafts.schemas import (
    ACTIVE_DRAFT_STATUSES,
    TABLE_KEPT_AS_TEXT_NOTE,
    DraftFileContent,
    DraftFileOutcome,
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
from rag_server.application.knowledge_base_drafts.storage import (
    ensure_valid_knowledge_base_id,
    read_upload_manifest,
    remove_directory,
    sanitize_file_name,
    store_upload,
    upload_paths,
    write_upload_manifest,
)
from rag_server.application.knowledge_bases.registry import available_knowledge_bases
from rag_server.application.knowledge_bases.schemas import KnowledgeBaseDetails
from rag_server.application.knowledge_bases.service import (
    forget_knowledge_base_state,
    ingest_lock_for,
)
from rag_server.application.providers.role_schemas import ProviderSelection
from rag_server.application.testsets.schemas import KnowledgeBaseAssignment
from rag_server.application.testsets.service import TestsetService
from rag_server.config import Settings
from rag_server.infrastructure.app_database.schemas import TestsetSummaryQuery
from rag_server.logging_config import get_logger

logger = get_logger(__name__)

UNEXPECTED_DRAFT_FAILURE = "draft processing stopped by an unexpected error; see server logs"
UNEXPECTED_PUBLISH_FAILURE = "publishing stopped by an unexpected error; see server logs"
DRAFT_PROCESSING_ERRORS = (RagSdkError, KnowledgeBaseDraftError, OSError)
FILE_COUNT_LIMIT = "file count"
PREVIEWABLE_SUFFIX = ".md"
TEXT_ENCODING = "utf-8"


def _concept_count(draft: KnowledgeBaseDraft) -> int:
    return sum(entry.kind == "concept" for entry in draft.tree)


def _cited_uploads(concept: ComposedConcept) -> set[str]:
    return {
        source.title
        for source in concept.sources
        if source.resource.startswith(UPLOAD_RESOURCE_SCHEME)
    }


def _with_composed_outcomes(
    outcomes: list[DraftFileOutcome], routed: FormatRoutedComposition
) -> list[DraftFileOutcome]:
    table_ids_by_file: dict[str, list[str]] = defaultdict(list)
    for table in routed.tables:
        table_ids_by_file[table.source_file].append(table.table_id)
    concepts_by_file = Counter(
        file_name
        for concept in routed.composition.bundle.concepts
        for file_name in _cited_uploads(concept)
    )
    return [
        outcome.model_copy(
            update={
                "table_note": TABLE_KEPT_AS_TEXT_NOTE
                if outcome.file_name in routed.tables_kept_as_text
                else outcome.table_note,
                "tables": table_ids_by_file.get(outcome.file_name, []),
                "concepts": concepts_by_file[outcome.file_name],
            }
        )
        for outcome in outcomes
    ]


# Called from worker threads, so the update replaces the whole frozen value in one assignment.
def _record_draft_progress(draft: KnowledgeBaseDraft, update: ProgressUpdate) -> None:
    draft.progress = update


class KnowledgeBaseDraftService:
    def __init__(
        self,
        *,
        settings: Settings,
        registry: KnowledgeBaseDraftRegistry,
        converter: DocumentConverter,
        validators: Sequence[BundleValidator],
        organisers: OrganiserModelResolver,
        tracing: TracingRuntime,
    ) -> None:
        self._settings = settings
        self._registry = registry
        self._converter = converter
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
        tabular_strategy: TabularStrategy | None = None,
    ) -> KnowledgeBaseDraft:
        paths = upload_paths(knowledge_base_id, self._settings)
        manifest = read_upload_manifest(paths)
        self._ensure_can_receive_documents(knowledge_base_id, manifest)
        formats = self._upload_formats(uploads)
        organiser = self._organiser(manifest, composer, language_model)
        models = self._organisers.models_for(organiser)
        draft = KnowledgeBaseDraft(
            knowledge_base_id=knowledge_base_id,
            title=manifest.title if manifest else (title or "").strip() or knowledge_base_id,
            mode=DraftMode.ADD_DOCUMENTS if manifest else DraftMode.CREATE,
            composer=organiser.composer,
            tabular_strategy=resolved_tabular_strategy(
                tabular_strategy, manifest, self._settings.default_tabular_strategy
            ),
            embedding_model=organiser.embedding_model,
            language_model=organiser.language_model,
            started_at=datetime.now(UTC),
        )
        remove_directory(paths.draft)
        self._registry.register(draft)
        uploads_are_stored = False
        try:
            new_documents = await self._store_uploads(paths, uploads, formats, manifest)
            uploads_are_stored = True
        finally:
            if not uploads_are_stored:
                self._registry.forget(knowledge_base_id)
                self._remove_draft_files(paths, manifest)
        sources = DraftSources(existing=manifest.documents if manifest else (), new=new_documents)
        previous_log = manifest.log if manifest else ()
        self._registry.track(
            draft, self._run_draft(draft, paths, sources, previous_log, organiser.composer, models)
        )
        logger.info(
            "knowledge_base_draft_started",
            knowledge_base_id=knowledge_base_id,
            mode=draft.mode.value,
            composer=organiser.composer.value,
            files=len(new_documents),
        )
        return draft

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
        draft = KnowledgeBaseDraft(
            knowledge_base_id=knowledge_base_id,
            title=(title or "").strip() or knowledge_base_id,
            mode=DraftMode.IMPORT_BUNDLE,
            composer=None,
            started_at=datetime.now(UTC),
        )
        remove_directory(paths.draft)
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
                self._remove_draft_files(paths, None)
        self._registry.track(draft, self._run_import(draft, paths))
        logger.info(
            "knowledge_base_import_started", knowledge_base_id=knowledge_base_id, files=len(uploads)
        )
        return draft

    def read_draft_file(self, knowledge_base_id: str, file_path: str) -> DraftFileContent:
        self.get_draft(knowledge_base_id)
        bundle_root = upload_paths(knowledge_base_id, self._settings).draft_bundle.resolve()
        candidate = (bundle_root / file_path).resolve()
        is_previewable = (
            candidate.is_relative_to(bundle_root)
            and candidate.suffix == PREVIEWABLE_SUFFIX
            and candidate.is_file()
        )
        if not is_previewable:
            raise UnknownDraftFileError(knowledge_base_id=knowledge_base_id, file_path=file_path)
        return DraftFileContent(
            path=candidate.relative_to(bundle_root).as_posix(),
            content=candidate.read_text(encoding=TEXT_ENCODING),
        )

    async def publish_draft(
        self, knowledge_base_id: str, *, reindex_lock: asyncio.Lock
    ) -> KnowledgeBaseDraft:
        draft = self.get_draft(knowledge_base_id)
        if draft.status is not DraftStatus.READY:
            raise DraftNotReadyError(knowledge_base_id=knowledge_base_id, status=draft.status.value)
        if draft.mode is not DraftMode.ADD_DOCUMENTS:
            ensure_valid_knowledge_base_id(knowledge_base_id, self._reserved_knowledge_base_ids())
        draft.status = DraftStatus.PUBLISHING
        try:
            async with reindex_lock, ingest_lock_for(knowledge_base_id):
                await asyncio.to_thread(publish_draft_files, draft, self._settings)
            draft.status = DraftStatus.PUBLISHED
            self._registry.forget(knowledge_base_id)
            logger.info(
                "knowledge_base_published",
                knowledge_base_id=knowledge_base_id,
                mode=draft.mode.value,
                concepts=_concept_count(draft),
            )
        finally:
            if draft.status is DraftStatus.PUBLISHING:
                draft.status = DraftStatus.FAILED
                draft.error = UNEXPECTED_PUBLISH_FAILURE
            draft.finished_at = datetime.now(UTC)
        return draft

    def discard_draft(self, knowledge_base_id: str) -> None:
        draft = self.get_draft(knowledge_base_id)
        if draft.status in ACTIVE_DRAFT_STATUSES:
            raise DraftInProgressError(knowledge_base_id=knowledge_base_id)
        paths = upload_paths(knowledge_base_id, self._settings)
        self._remove_draft_files(paths, read_upload_manifest(paths))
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
        vector_store: VectorStore,
        graph_store: GraphStore | None,
        lexical_store: LexicalStore,
        index_builds: IndexBuildRegistry,
        testset_service: TestsetService,
        reindex_lock: asyncio.Lock,
    ) -> None:
        self._uploaded_manifest(knowledge_base_id)
        self._ensure_not_busy(knowledge_base_id, index_builds)
        async with reindex_lock, ingest_lock_for(knowledge_base_id):
            self._ensure_not_busy(knowledge_base_id, index_builds)
            await asyncio.to_thread(
                self._delete_stored_data,
                knowledge_base_id,
                vector_store,
                graph_store,
                lexical_store,
                testset_service,
            )
        index_builds.forget_knowledge_base(knowledge_base_id)
        self._registry.forget(knowledge_base_id)
        forget_knowledge_base_state(knowledge_base_id)
        logger.info("knowledge_base_deleted", knowledge_base_id=knowledge_base_id)

    def _organiser(
        self,
        manifest: UploadManifest | None,
        composer: BundleComposerName | None,
        language_model: ProviderSelection | None,
    ) -> DraftOrganiser:
        if manifest is None:
            return self._organisers.resolved_organiser(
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
        if manifest is not None and manifest.source == "okf_bundle":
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

    def _ensure_not_busy(self, knowledge_base_id: str, index_builds: IndexBuildRegistry) -> None:
        if self._registry.is_active(knowledge_base_id):
            raise KnowledgeBaseBusyError(
                knowledge_base_id=knowledge_base_id, reason="a draft is being processed"
            )
        if index_builds.is_building_any(knowledge_base_id):
            raise KnowledgeBaseBusyError(
                knowledge_base_id=knowledge_base_id, reason="an index is still building"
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

    def _remove_draft_files(
        self, paths: KnowledgeBaseUploadPaths, manifest: UploadManifest | None
    ) -> None:
        remove_directory(paths.draft)
        if manifest is None:
            remove_directory(paths.root)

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
            conversions, outcomes = await asyncio.to_thread(
                convert_documents, self._converter, paths, sources, listener
            )
            draft.files = outcomes
            draft.status = DraftStatus.COMPOSING
            routed, tree = await asyncio.to_thread(
                partial(
                    compose_bundle,
                    draft,
                    paths,
                    conversions,
                    previous_log,
                    composer_name=composer,
                    tabular_strategy=draft.tabular_strategy
                    or self._settings.default_tabular_strategy,
                    models=models,
                    settings=self._settings,
                    tracing=self._tracing,
                    progress=listener,
                )
            )
            composition = routed.composition
            draft.files = _with_composed_outcomes(draft.files, routed)
            draft.layout = composition.layout
            draft.usage = composition.usage
            draft.log = list(composition.bundle.log)
            draft.tree = tree
            draft.status = DraftStatus.VALIDATING
            findings, validators_run = await asyncio.to_thread(
                validate_bundle, self._validators, paths, listener
            )
            draft.findings = findings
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

    async def _run_import(self, draft: KnowledgeBaseDraft, paths: KnowledgeBaseUploadPaths) -> None:
        try:
            draft.status = DraftStatus.VALIDATING
            unpacked_ignored = await asyncio.to_thread(
                prepare_imported_bundle, paths, self._settings
            )
            draft.ignored_files = [*draft.ignored_files, *unpacked_ignored]
            write_okflint_manifest(paths)
            findings, validators_run = await asyncio.to_thread(
                validate_bundle, self._validators, paths, partial(_record_draft_progress, draft)
            )
            draft.findings = findings
            draft.validators_run = validators_run
            if not any(finding.severity is ValidationSeverity.ERROR for finding in findings):
                draft.tree = await asyncio.to_thread(
                    imported_bundle_tree, draft.knowledge_base_id, paths.draft_bundle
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
            concepts=_concept_count(draft),
            warnings=len(draft.findings),
        )

    def _delete_stored_data(
        self,
        knowledge_base_id: str,
        vector_store: VectorStore,
        graph_store: GraphStore | None,
        lexical_store: LexicalStore,
        testset_service: TestsetService,
    ) -> None:
        collection_prefix = f"{collection_name_prefix_for(knowledge_base_id)}_"
        for collection in vector_store.list_collections():
            if collection.startswith(collection_prefix):
                vector_store.delete_collection(collection)
        for collection in lexical_store.list_collections():
            if collection.startswith(collection_prefix):
                lexical_store.delete_collection(collection)
        if graph_store is not None:
            self._delete_graph(knowledge_base_id, graph_store)
        self._unassign_testsets(knowledge_base_id, testset_service)
        remove_directory(self._settings.knowledge_bases_directory / knowledge_base_id)
        remove_directory(upload_paths(knowledge_base_id, self._settings).root)

    def _delete_graph(self, knowledge_base_id: str, graph_store: GraphStore) -> None:
        try:
            graph_store.delete_knowledge_base(knowledge_base_id)
        except GraphStoreOperationError as error:
            # Bootstrap prunes graph data of knowledge bases missing on disk, so cleanup can wait.
            logger.warning(
                "knowledge_base_graph_cleanup_deferred",
                knowledge_base_id=knowledge_base_id,
                error=str(error),
            )

    def _unassign_testsets(self, knowledge_base_id: str, testset_service: TestsetService) -> None:
        query = TestsetSummaryQuery(knowledge_base_id=knowledge_base_id)
        while assigned_testsets := testset_service.list_testsets(query):
            for testset in assigned_testsets:
                remaining_ids = tuple(
                    assigned_id
                    for assigned_id in testset.knowledge_base_ids
                    if assigned_id != knowledge_base_id
                )
                testset_service.assign_knowledge_bases(
                    testset.testset_id, KnowledgeBaseAssignment(knowledge_base_ids=remaining_ids)
                )


def discard_stale_drafts(settings: Settings) -> None:
    uploads_directory = settings.knowledge_base_uploads_directory
    if uploads_directory.is_dir():
        for upload_root in sorted(uploads_directory.iterdir()):
            paths = KnowledgeBaseUploadPaths(root=upload_root)
            remove_directory(paths.draft)
            if not paths.manifest.is_file():
                remove_directory(upload_root)
    recover_interrupted_publishes(settings)
    logger.info("stale_knowledge_base_drafts_discarded")
