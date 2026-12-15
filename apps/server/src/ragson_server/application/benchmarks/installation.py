import tarfile
from datetime import UTC, datetime
from pathlib import Path

from pydantic import ValidationError

from ragson_server.application.benchmarks.errors import (
    BenchmarkAlreadyInstalledError,
    BenchmarkArchiveError,
)
from ragson_server.application.knowledge_base_drafts.publishing import (
    PUBLISHING_FOLDER_SUFFIX,
)
from ragson_server.application.knowledge_base_drafts.schemas import (
    BENCHMARK_UPLOAD_SOURCE,
    UploadManifest,
)
from ragson_server.application.knowledge_base_drafts.storage import (
    remove_directory,
    upload_paths,
    write_upload_manifest,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.schemas import BenchmarkSpec
from ragson_server.infrastructure.testsets.schemas import TestsetFile

BUNDLE_INDEX_FILE = "index.md"
SAFE_MEMBERS_ONLY = "data"
ARCHIVE_FAILURES = (tarfile.TarError, OSError)


def knowledge_base_folder(spec: BenchmarkSpec, settings: Settings) -> Path:
    return settings.knowledge_bases_directory / spec.knowledge_base_id


# A crash before the manifest is written leaves this folder for the boot to remove, as it does
# for an interrupted draft publish.
def staging_folder(spec: BenchmarkSpec, settings: Settings) -> Path:
    target = knowledge_base_folder(spec, settings)
    return target.with_name(f".{target.name}.{PUBLISHING_FOLDER_SUFFIX}")


def unpack_bundle(spec: BenchmarkSpec, archive: Path, staging: Path) -> None:
    remove_directory(staging)
    staging.mkdir(parents=True)
    try:
        with tarfile.open(archive, "r:gz") as bundle_archive:
            bundle_archive.extractall(staging, filter=SAFE_MEMBERS_ONLY)
    except ARCHIVE_FAILURES as error:
        remove_directory(staging)
        raise BenchmarkArchiveError(benchmark_id=spec.benchmark_id, cause=str(error)) from error
    if not (staging / BUNDLE_INDEX_FILE).is_file():
        remove_directory(staging)
        raise BenchmarkArchiveError(
            benchmark_id=spec.benchmark_id, cause=f"the bundle has no root {BUNDLE_INDEX_FILE}"
        )


def read_benchmark_testset(spec: BenchmarkSpec, testset_path: Path) -> TestsetFile:
    try:
        return TestsetFile.model_validate_json(testset_path.read_bytes())
    except (ValidationError, OSError) as error:
        raise BenchmarkArchiveError(benchmark_id=spec.benchmark_id, cause=str(error)) from error


def publish_benchmark(spec: BenchmarkSpec, staging: Path, settings: Settings) -> None:
    target = knowledge_base_folder(spec, settings)
    if target.exists():
        raise BenchmarkAlreadyInstalledError(
            benchmark_id=spec.benchmark_id, knowledge_base_id=spec.knowledge_base_id
        )
    installed_at = datetime.now(UTC)
    write_upload_manifest(
        upload_paths(spec.knowledge_base_id, settings),
        UploadManifest(
            knowledge_base_id=spec.knowledge_base_id,
            title=spec.title,
            description=spec.description,
            source=BENCHMARK_UPLOAD_SOURCE,
            composer=None,
            created_at=installed_at,
            updated_at=installed_at,
            documents=(),
            log=(),
        ),
    )
    staging.replace(target)
