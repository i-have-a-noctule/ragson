from pathlib import Path

import httpx
from huggingface_hub import hf_hub_download
from huggingface_hub.errors import HfHubHTTPError

from ragson_server.infrastructure.benchmarks.errors import BenchmarkDownloadError
from ragson_server.infrastructure.benchmarks.schemas import BenchmarkFiles
from ragson_server.infrastructure.catalogs.schemas import BenchmarkSpec

DATASET_REPOSITORY_TYPE = "dataset"
BUNDLE_VERSION_FOLDER = "v1"
ARCHIVE_FILE = "knowledge_base.tar.gz"
TESTSET_FILE = "testset.json"
DOWNLOAD_FAILURES = (HfHubHTTPError, httpx.HTTPError, OSError)


def download_benchmark_files(spec: BenchmarkSpec) -> BenchmarkFiles:
    try:
        return BenchmarkFiles(
            archive=_download(spec, ARCHIVE_FILE), testset=_download(spec, TESTSET_FILE)
        )
    except DOWNLOAD_FAILURES as error:
        raise BenchmarkDownloadError(benchmark_id=spec.benchmark_id, cause=str(error)) from error


def _download(spec: BenchmarkSpec, file_name: str) -> Path:
    return Path(
        hf_hub_download(
            spec.repository_id,
            f"{spec.benchmark_id}/{BUNDLE_VERSION_FOLDER}/{file_name}",
            repo_type=DATASET_REPOSITORY_TYPE,
            revision=spec.revision,
        )
    )
