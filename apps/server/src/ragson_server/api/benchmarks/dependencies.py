from collections.abc import Generator
from contextlib import contextmanager

from fastapi import Depends, HTTPException, status

from ragson_server.application.benchmarks.errors import (
    BenchmarkAlreadyInstalledError,
    BenchmarkInstallRunningError,
    UnknownBenchmarkError,
)
from ragson_server.application.benchmarks.registry import BenchmarkInstallRegistry
from ragson_server.application.benchmarks.schemas import BenchmarkDownloader
from ragson_server.application.benchmarks.service import BenchmarkService
from ragson_server.composition import (
    get_app_database_opener,
    get_benchmark_downloader,
    get_benchmark_installs,
    get_settings,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.app_database.base import AppDatabaseOpener

CONFLICT_ERRORS = (BenchmarkAlreadyInstalledError, BenchmarkInstallRunningError)


def get_benchmark_service(
    settings: Settings = Depends(get_settings),
    registry: BenchmarkInstallRegistry = Depends(get_benchmark_installs),
    download: BenchmarkDownloader = Depends(get_benchmark_downloader),
    open_app_database: AppDatabaseOpener = Depends(get_app_database_opener),
) -> BenchmarkService:
    return BenchmarkService(
        settings=settings,
        registry=registry,
        download=download,
        open_app_database=open_app_database,
    )


@contextmanager
def benchmark_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except UnknownBenchmarkError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
    except CONFLICT_ERRORS as error:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(error)) from error
