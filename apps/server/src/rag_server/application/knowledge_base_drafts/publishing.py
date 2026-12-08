import errno
import shutil
from datetime import UTC, datetime
from pathlib import Path

from rag_sdk.authoring.schemas import TabularStrategy
from rag_sdk.lexical.schemas import TextLanguage
from rag_server.application.knowledge_base_drafts.schemas import (
    DraftMode,
    KnowledgeBaseDraft,
    UploadedDocument,
    UploadManifest,
)
from rag_server.application.knowledge_base_drafts.storage import (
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


def _published_documents(draft: KnowledgeBaseDraft) -> tuple[UploadedDocument, ...]:
    return tuple(
        UploadedDocument(
            file_name=outcome.file_name,
            format=outcome.format,
            sha256=outcome.sha256,
            size_bytes=outcome.size_bytes,
            asset_path=outcome.asset_path,
        )
        for outcome in draft.files
        if outcome.duplicate_of is None and outcome.asset_path is not None
    )


def _move_directory(source: Path, destination: Path) -> None:
    try:
        source.replace(destination)
    except OSError as error:
        # The uploads and the knowledge bases can sit on two disks, where a rename fails.
        if error.errno != errno.EXDEV:
            raise
        shutil.move(source, destination)


def publish_draft_files(draft: KnowledgeBaseDraft, settings: Settings) -> None:
    paths = upload_paths(draft.knowledge_base_id, settings)
    previous_manifest = read_upload_manifest(paths)
    target = settings.knowledge_bases_directory / draft.knowledge_base_id
    staging = _hidden_sibling(target, PUBLISHING_FOLDER_SUFFIX)
    previous = _hidden_sibling(target, PREVIOUS_FOLDER_SUFFIX)
    remove_directory(staging)
    target.parent.mkdir(parents=True, exist_ok=True)
    _move_directory(paths.draft_bundle, staging)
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
            text_language=previous_manifest.text_language
            if previous_manifest
            else TextLanguage.ENGLISH,
            embedding_model=draft.embedding_model,
            language_model=draft.language_model,
            created_at=previous_manifest.created_at if previous_manifest else datetime.now(UTC),
            updated_at=datetime.now(UTC),
            documents=_published_documents(draft),
            log=tuple(draft.log),
        ),
    )
    remove_directory(previous)
    if target.exists():
        target.replace(previous)
    staging.replace(target)
    remove_directory(previous)
    remove_directory(paths.draft)
    remove_directory(paths.legacy_originals)
    remove_directory(paths.converted)
    paths.tables_database.unlink(missing_ok=True)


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
