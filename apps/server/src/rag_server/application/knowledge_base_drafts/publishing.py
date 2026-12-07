import shutil
from datetime import UTC, datetime
from pathlib import Path

from rag_sdk.authoring.schemas import TabularStrategy
from rag_sdk.conversion.schemas import ConversionStatus
from rag_server.application.knowledge_base_drafts.schemas import (
    DraftFileOutcome,
    DraftMode,
    KnowledgeBaseDraft,
    KnowledgeBaseUploadPaths,
    UploadedDocument,
    UploadManifest,
)
from rag_server.application.knowledge_base_drafts.storage import (
    move_directory_contents,
    read_upload_manifest,
    remove_directory,
    upload_paths,
    write_upload_manifest,
)
from rag_server.config import Settings
from rag_server.logging_config import get_logger

logger = get_logger(__name__)

PUBLISHING_FOLDER_SUFFIX = "publishing"
PREVIOUS_FOLDER_SUFFIX = "previous"


def _hidden_sibling(target: Path, suffix: str) -> Path:
    return target.with_name(f".{target.name}.{suffix}")


def _is_kept_on_publish(outcome: DraftFileOutcome) -> bool:
    return outcome.status is not ConversionStatus.FAILED and outcome.duplicate_of is None


def _move_kept_originals(
    paths: KnowledgeBaseUploadPaths, draft: KnowledgeBaseDraft
) -> tuple[UploadedDocument, ...]:
    paths.originals.mkdir(parents=True, exist_ok=True)
    kept_documents: list[UploadedDocument] = []
    for outcome in draft.files:
        if not (outcome.is_new and _is_kept_on_publish(outcome)):
            continue
        stored_original = paths.draft_originals / outcome.file_name
        stored_original.replace(paths.originals / outcome.file_name)
        kept_documents.append(
            UploadedDocument(
                file_name=outcome.file_name,
                format=outcome.format,
                sha256=outcome.sha256,
                size_bytes=outcome.size_bytes,
            )
        )
    return tuple(kept_documents)


def _publish_tables_database(paths: KnowledgeBaseUploadPaths) -> None:
    if paths.draft_tables_database.is_file():
        paths.draft_tables_database.replace(paths.tables_database)
        return
    paths.tables_database.unlink(missing_ok=True)


def resolved_tabular_strategy(
    requested: TabularStrategy | None,
    manifest: UploadManifest | None,
    default: TabularStrategy,
) -> TabularStrategy:
    if requested is not None:
        return requested
    if manifest is not None:
        return manifest.tabular_strategy
    return default


def publish_draft_files(draft: KnowledgeBaseDraft, settings: Settings) -> None:
    paths = upload_paths(draft.knowledge_base_id, settings)
    previous_manifest = read_upload_manifest(paths)
    target = settings.knowledge_bases_directory / draft.knowledge_base_id
    staging = _hidden_sibling(target, PUBLISHING_FOLDER_SUFFIX)
    previous = _hidden_sibling(target, PREVIOUS_FOLDER_SUFFIX)
    remove_directory(staging)
    shutil.copytree(paths.draft_bundle, staging)
    kept_new_documents = _move_kept_originals(paths, draft)
    remove_directory(paths.converted)
    move_directory_contents(paths.draft_converted, paths.converted)
    # Details edited while the draft was open win over the title the draft started with.
    write_upload_manifest(
        paths,
        UploadManifest(
            knowledge_base_id=draft.knowledge_base_id,
            title=previous_manifest.title if previous_manifest else draft.title,
            description=previous_manifest.description if previous_manifest else None,
            source="okf_bundle" if draft.mode is DraftMode.IMPORT_BUNDLE else "documents",
            composer=draft.composer,
            tabular_strategy=resolved_tabular_strategy(
                draft.tabular_strategy, previous_manifest, settings.default_tabular_strategy
            ),
            embedding_model=draft.embedding_model,
            language_model=draft.language_model,
            created_at=previous_manifest.created_at if previous_manifest else datetime.now(UTC),
            updated_at=datetime.now(UTC),
            documents=(
                *(previous_manifest.documents if previous_manifest else ()),
                *kept_new_documents,
            ),
            log=tuple(draft.log),
        ),
    )
    remove_directory(previous)
    if target.exists():
        target.replace(previous)
    staging.replace(target)
    _publish_tables_database(paths)
    remove_directory(previous)
    remove_directory(paths.draft)


def _restore_interrupted_publishes(settings: Settings) -> None:
    knowledge_bases_directory = settings.knowledge_bases_directory
    for staging in sorted(knowledge_bases_directory.glob(f".*.{PUBLISHING_FOLDER_SUFFIX}")):
        knowledge_base_id = staging.name.removeprefix(".").removesuffix(
            f".{PUBLISHING_FOLDER_SUFFIX}"
        )
        target = knowledge_bases_directory / knowledge_base_id
        # The manifest is written only after the staged copy is complete, so with no target the
        # staged copy is the published bundle that a crash kept from being swapped in.
        has_published_manifest = upload_paths(knowledge_base_id, settings).manifest.is_file()
        if staging.is_dir() and not target.exists() and has_published_manifest:
            staging.replace(target)
            logger.warning("interrupted_publish_restored", knowledge_base_id=knowledge_base_id)


def recover_interrupted_publishes(settings: Settings) -> None:
    knowledge_bases_directory = settings.knowledge_bases_directory
    if not knowledge_bases_directory.is_dir():
        return
    _restore_interrupted_publishes(settings)
    for leftover in sorted(knowledge_bases_directory.glob(".*.*")):
        is_publish_leftover = leftover.name.endswith(
            (f".{PUBLISHING_FOLDER_SUFFIX}", f".{PREVIOUS_FOLDER_SUFFIX}")
        )
        if leftover.is_dir() and is_publish_leftover:
            remove_directory(leftover)
