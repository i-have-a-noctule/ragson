import re
import shutil
import zipfile
from collections.abc import Sequence
from pathlib import Path, PurePosixPath

from rag_sdk.authoring.asset_writer import INDEX_FILE_NAME, LOG_FILE_NAME, LOG_TITLE
from rag_sdk.authoring.schemas import ConceptType
from rag_sdk.knowledge.okf_loader import OKFKnowledgeBaseLoader
from rag_sdk.knowledge.schemas import KnowledgeBaseSource
from rag_server.application.knowledge_base_drafts.errors import (
    BundleArchiveError,
    EmptyUploadError,
    UploadLimitExceededError,
)
from rag_server.application.knowledge_base_drafts.schemas import (
    DraftTreeEntry,
    KnowledgeBaseUploadPaths,
    UploadedFileStream,
)
from rag_server.application.knowledge_base_drafts.storage import store_upload
from rag_server.config import Settings

ARCHIVE_SUFFIX = ".zip"
MARKDOWN_SUFFIX = ".md"
COPY_CHUNK_BYTES = 1024 * 1024
TEXT_ENCODING = "utf-8"
FILE_COUNT_LIMIT = "bundle file count"
UNPACKED_SIZE_LIMIT = "unpacked bundle size"
IGNORED_PATH_PARTS = frozenset({"__MACOSX", ".DS_Store", ".git"})
UNSAFE_SEGMENT_CHARACTERS = re.compile(r"[^A-Za-z0-9._ -]")
FIRST_HEADING = re.compile(r"^#\s+(.+)$", re.MULTILINE)
CONCEPT_TYPES = frozenset(concept_type.value for concept_type in ConceptType)
NO_ROOT_INDEX = "no index.md at the bundle root or inside a single top-level folder"


def _safe_relative_path(raw_path: str) -> PurePosixPath | None:
    parts = [part for part in raw_path.replace("\\", "/").split("/") if part not in ("", ".")]
    if not parts or ".." in parts or any(part in IGNORED_PATH_PARTS for part in parts):
        return None
    if any(part.startswith(".") for part in parts):
        return None
    return PurePosixPath(*(UNSAFE_SEGMENT_CHARACTERS.sub("_", part) for part in parts))


def _is_archive_upload(uploads: Sequence[UploadedFileStream]) -> bool:
    return len(uploads) == 1 and (uploads[0].filename or "").lower().endswith(ARCHIVE_SUFFIX)


async def store_bundle_uploads(
    uploads: Sequence[UploadedFileStream],
    relative_paths: Sequence[str],
    paths: KnowledgeBaseUploadPaths,
    settings: Settings,
) -> list[str]:
    if not uploads:
        raise EmptyUploadError
    if len(uploads) > settings.okf_import_max_files:
        raise UploadLimitExceededError(
            limit_name=FILE_COUNT_LIMIT, limit=settings.okf_import_max_files, actual=len(uploads)
        )
    if _is_archive_upload(uploads):
        await store_upload(
            uploads[0],
            paths.draft_bundle_archive,
            max_file_bytes=settings.upload_max_total_bytes,
            remaining_total_bytes=settings.upload_max_total_bytes,
        )
        return []
    ignored: list[str] = []
    remaining_total_bytes = settings.upload_max_total_bytes
    for position, upload in enumerate(uploads):
        raw_path = relative_paths[position] if position < len(relative_paths) else ""
        raw_path = raw_path or upload.filename or ""
        relative_path = _safe_relative_path(raw_path)
        if relative_path is None or relative_path.suffix.lower() != MARKDOWN_SUFFIX:
            ignored.append(raw_path)
            continue
        stored = await store_upload(
            upload,
            paths.draft_bundle / relative_path,
            max_file_bytes=settings.upload_max_file_bytes,
            remaining_total_bytes=remaining_total_bytes,
        )
        remaining_total_bytes -= stored.size_bytes
    return ignored


def _extract_member(
    archive: zipfile.ZipFile, member: zipfile.ZipInfo, destination: Path, budget: int
) -> int:
    destination.parent.mkdir(parents=True, exist_ok=True)
    written = 0
    with archive.open(member) as source, destination.open("wb") as target:
        while chunk := source.read(COPY_CHUNK_BYTES):
            written += len(chunk)
            if written > budget:
                raise UploadLimitExceededError(
                    limit_name=UNPACKED_SIZE_LIMIT, limit=budget, actual=written
                )
            target.write(chunk)
    return written


def _unpack_archive(paths: KnowledgeBaseUploadPaths, settings: Settings) -> list[str]:
    ignored: list[str] = []
    remaining_bytes = settings.upload_max_total_bytes
    try:
        with zipfile.ZipFile(paths.draft_bundle_archive) as archive:
            members = [member for member in archive.infolist() if not member.is_dir()]
            if len(members) > settings.okf_import_max_files:
                raise UploadLimitExceededError(
                    limit_name=FILE_COUNT_LIMIT,
                    limit=settings.okf_import_max_files,
                    actual=len(members),
                )
            for member in members:
                relative_path = _safe_relative_path(member.filename)
                if relative_path is None or relative_path.suffix.lower() != MARKDOWN_SUFFIX:
                    ignored.append(member.filename)
                    continue
                remaining_bytes -= _extract_member(
                    archive, member, paths.draft_bundle / relative_path, remaining_bytes
                )
    except zipfile.BadZipFile as error:
        raise BundleArchiveError(reason="the file is not a valid .zip archive") from error
    paths.draft_bundle_archive.unlink(missing_ok=True)
    return ignored


def _hoist_single_top_folder(bundle_root: Path) -> None:
    if (bundle_root / INDEX_FILE_NAME).is_file():
        return
    entries = list(bundle_root.iterdir()) if bundle_root.is_dir() else []
    if len(entries) != 1 or not entries[0].is_dir():
        raise BundleArchiveError(reason=NO_ROOT_INDEX)
    top_folder = entries[0]
    if not (top_folder / INDEX_FILE_NAME).is_file():
        raise BundleArchiveError(reason=NO_ROOT_INDEX)
    for entry in sorted(top_folder.iterdir()):
        entry.replace(bundle_root / entry.name)
    shutil.rmtree(top_folder)


def prepare_imported_bundle(paths: KnowledgeBaseUploadPaths, settings: Settings) -> list[str]:
    paths.draft_bundle.mkdir(parents=True, exist_ok=True)
    ignored = _unpack_archive(paths, settings) if paths.draft_bundle_archive.is_file() else []
    _hoist_single_top_folder(paths.draft_bundle)
    return ignored


def _first_heading(markdown_path: Path, fallback: str) -> str:
    match = FIRST_HEADING.search(markdown_path.read_text(encoding=TEXT_ENCODING))
    return match.group(1).strip() if match else fallback


def imported_bundle_tree(knowledge_base_id: str, bundle_root: Path) -> list[DraftTreeEntry]:
    bundle = OKFKnowledgeBaseLoader().load(
        KnowledgeBaseSource(knowledge_base_id=knowledge_base_id, root=bundle_root)
    )
    concepts_by_path = {concept.path: concept for concept in bundle.concepts}
    entries: list[DraftTreeEntry] = []
    for markdown_path in sorted(bundle_root.rglob(f"*{MARKDOWN_SUFFIX}")):
        relative_path = markdown_path.relative_to(bundle_root).as_posix()
        characters = len(markdown_path.read_text(encoding=TEXT_ENCODING))
        concept = concepts_by_path.get(relative_path)
        if relative_path == LOG_FILE_NAME:
            log_entry = DraftTreeEntry(
                path=relative_path, kind="log", title=LOG_TITLE, characters=characters
            )
            entries.append(log_entry)
        elif concept is not None:
            entries.append(
                DraftTreeEntry(
                    path=relative_path,
                    kind="concept",
                    title=concept.title,
                    concept_type=ConceptType(concept.concept_type)
                    if concept.concept_type in CONCEPT_TYPES
                    else None,
                    characters=characters,
                )
            )
        elif markdown_path.name == INDEX_FILE_NAME:
            folder_name = markdown_path.parent.name or knowledge_base_id
            entries.append(
                DraftTreeEntry(
                    path=relative_path,
                    kind="index",
                    title=_first_heading(markdown_path, folder_name),
                    characters=characters,
                )
            )
    return entries
