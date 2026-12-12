import re
import shutil
import stat
import zipfile
from collections.abc import Sequence
from pathlib import Path, PurePosixPath

from ragson_sdk.authoring.asset_writer import INDEX_FILE_NAME
from ragson_server.application.knowledge_base_drafts.errors import (
    BundleArchiveError,
    EmptyUploadError,
    UploadLimitExceededError,
)
from ragson_server.application.knowledge_base_drafts.schemas import (
    KnowledgeBaseUploadPaths,
    UploadedFileStream,
)
from ragson_server.application.knowledge_base_drafts.storage import store_upload
from ragson_server.config import Settings

ARCHIVE_SUFFIX = ".zip"
COPY_CHUNK_BYTES = 1024 * 1024
ZIP_UNIX_MODE_SHIFT = 16
FILE_COUNT_LIMIT = "bundle file count"
UNPACKED_SIZE_LIMIT = "unpacked bundle size"
IGNORED_PATH_PARTS = frozenset({"__MACOSX", ".DS_Store", ".git"})
UNSAFE_SEGMENT_CHARACTERS = re.compile(r'[\x00-\x1f\x7f\\:*?"<>|]')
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
        if relative_path is None:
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


def _is_symbolic_link(member: zipfile.ZipInfo) -> bool:
    return stat.S_ISLNK(member.external_attr >> ZIP_UNIX_MODE_SHIFT)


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
                if relative_path is None or _is_symbolic_link(member):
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
