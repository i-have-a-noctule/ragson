import hashlib
import re
import shutil
import unicodedata
from collections.abc import Collection, Sequence
from pathlib import Path, PurePath
from typing import BinaryIO

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.vector_stores.naming import collection_name_prefix_for
from ragson_server.application.knowledge_base_drafts.errors import (
    InvalidKnowledgeBaseIdError,
    KnowledgeBaseIdConflictError,
    UnsupportedUploadError,
    UploadLimitExceededError,
)
from ragson_server.application.knowledge_base_drafts.schemas import (
    BENCHMARK_UPLOAD_SOURCE,
    KnowledgeBaseUploadPaths,
    StoredUpload,
    UploadedFileStream,
    UploadManifest,
)
from ragson_server.application.knowledge_bases.schemas import KnowledgeBaseOrigin
from ragson_server.config import Settings

KNOWLEDGE_BASE_ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9_]{0,36}$")
COLLECTION_ID_SEPARATOR = "_"
UNSAFE_FILE_NAME_CHARACTERS = re.compile(r"[^A-Za-z0-9._-]")
COPY_CHUNK_BYTES = 1024 * 1024
FIRST_DUPLICATE_SUFFIX = 2
MAX_FILE_STEM_CHARACTERS = 150
MANIFEST_ENCODING = "utf-8"
PER_FILE_LIMIT = "per-file size"
TOTAL_LIMIT = "total upload size"


def upload_paths(knowledge_base_id: str, settings: Settings) -> KnowledgeBaseUploadPaths:
    return KnowledgeBaseUploadPaths(
        root=settings.knowledge_base_uploads_directory / knowledge_base_id
    )


def _collection_names_collide(first_id: str, second_id: str) -> bool:
    first_prefix = collection_name_prefix_for(first_id)
    second_prefix = collection_name_prefix_for(second_id)
    return (
        first_prefix == second_prefix
        or first_prefix.startswith(f"{second_prefix}{COLLECTION_ID_SEPARATOR}")
        or second_prefix.startswith(f"{first_prefix}{COLLECTION_ID_SEPARATOR}")
    )


def ensure_valid_knowledge_base_id(knowledge_base_id: str, existing_ids: Sequence[str]) -> None:
    if not KNOWLEDGE_BASE_ID_PATTERN.fullmatch(knowledge_base_id):
        raise InvalidKnowledgeBaseIdError(knowledge_base_id=knowledge_base_id)
    conflicting_id = next(
        (
            existing_id
            for existing_id in existing_ids
            if existing_id != knowledge_base_id
            and _collection_names_collide(knowledge_base_id, existing_id)
        ),
        None,
    )
    if conflicting_id is not None:
        raise KnowledgeBaseIdConflictError(
            knowledge_base_id=knowledge_base_id, conflicting_id=conflicting_id
        )


def read_upload_manifest(paths: KnowledgeBaseUploadPaths) -> UploadManifest | None:
    if not paths.manifest.is_file():
        return None
    return UploadManifest.model_validate_json(paths.manifest.read_text(encoding=MANIFEST_ENCODING))


def knowledge_base_origin(knowledge_base_id: str, settings: Settings) -> KnowledgeBaseOrigin:
    return origin_of(read_upload_manifest(upload_paths(knowledge_base_id, settings)))


def origin_of(manifest: UploadManifest | None) -> KnowledgeBaseOrigin:
    if manifest is None:
        return KnowledgeBaseOrigin.BUILT_IN
    if manifest.source == BENCHMARK_UPLOAD_SOURCE:
        return KnowledgeBaseOrigin.BENCHMARK
    if manifest.source == "okf_bundle":
        return KnowledgeBaseOrigin.IMPORTED
    return KnowledgeBaseOrigin.UPLOADED


def write_upload_manifest(paths: KnowledgeBaseUploadPaths, manifest: UploadManifest) -> None:
    paths.root.mkdir(parents=True, exist_ok=True)
    staged_manifest = paths.manifest.with_suffix(".json.tmp")
    staged_manifest.write_text(manifest.model_dump_json(indent=2), encoding=MANIFEST_ENCODING)
    staged_manifest.replace(paths.manifest)


def _with_suffix_number(file_name: str, number: int) -> str:
    path = PurePath(file_name)
    return f"{path.stem}-{number}{path.suffix}"


def sanitize_file_name(raw_name: str, taken: Collection[str]) -> str:
    base_name = PurePath(raw_name.replace("\\", "/")).name
    normalized = unicodedata.normalize("NFKC", base_name)
    unbounded_name = PurePath(UNSAFE_FILE_NAME_CHARACTERS.sub("_", normalized).lstrip("."))
    if not unbounded_name.stem:
        raise UnsupportedUploadError(file_name=raw_name)
    safe_name = f"{unbounded_name.stem[:MAX_FILE_STEM_CHARACTERS]}{unbounded_name.suffix}"
    taken_folded = {name.casefold() for name in taken}
    candidate = safe_name
    number = FIRST_DUPLICATE_SUFFIX
    while candidate.casefold() in taken_folded:
        candidate = _with_suffix_number(safe_name, number)
        number += 1
    return candidate


def _ensure_within_limits(size: int, *, max_file_bytes: int, remaining_total_bytes: int) -> None:
    if size > max_file_bytes:
        raise UploadLimitExceededError(limit_name=PER_FILE_LIMIT, limit=max_file_bytes, actual=size)
    if size > remaining_total_bytes:
        raise UploadLimitExceededError(
            limit_name=TOTAL_LIMIT, limit=remaining_total_bytes, actual=size
        )


def _opened_for_write(destination: Path) -> BinaryIO:
    destination.parent.mkdir(parents=True, exist_ok=True)
    return destination.open("wb")


def _write_and_hash(stored_file: BinaryIO, digest: "hashlib._Hash", chunk: bytes) -> None:
    digest.update(chunk)
    stored_file.write(chunk)


async def store_upload(
    upload: UploadedFileStream,
    destination: Path,
    *,
    max_file_bytes: int,
    remaining_total_bytes: int,
) -> StoredUpload:
    digest = hashlib.sha256()
    size = 0
    stored_file = await run_blocking(BlockingPool.FILES_AND_CPU, _opened_for_write, destination)
    try:
        with stored_file:
            while chunk := await upload.read(COPY_CHUNK_BYTES):
                size += len(chunk)
                _ensure_within_limits(
                    size, max_file_bytes=max_file_bytes, remaining_total_bytes=remaining_total_bytes
                )
                await run_blocking(
                    BlockingPool.FILES_AND_CPU, _write_and_hash, stored_file, digest, chunk
                )
    except UploadLimitExceededError:
        await run_blocking(BlockingPool.FILES_AND_CPU, destination.unlink, missing_ok=True)
        raise
    return StoredUpload(size_bytes=size, sha256=digest.hexdigest())


def remove_directory(directory: Path) -> None:
    shutil.rmtree(directory, ignore_errors=True)


def move_directory_contents(source: Path, destination: Path) -> None:
    if not source.is_dir():
        return
    destination.mkdir(parents=True, exist_ok=True)
    for entry in sorted(source.iterdir()):
        entry.replace(destination / entry.name)
