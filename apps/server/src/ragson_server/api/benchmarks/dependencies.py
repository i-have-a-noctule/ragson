from collections.abc import Generator
from contextlib import contextmanager

from fastapi import Depends, HTTPException, status

from ragson_server.application.benchmarks.errors import UnknownBenchmarkError
from ragson_server.application.benchmarks.registry import BenchmarkInstallRegistry
from ragson_server.application.benchmarks.service import BenchmarkService
from ragson_server.composition import get_benchmark_installs, get_settings
from ragson_server.config import Settings


def get_benchmark_service(
    settings: Settings = Depends(get_settings),
    registry: BenchmarkInstallRegistry = Depends(get_benchmark_installs),
) -> BenchmarkService:
    return BenchmarkService(settings=settings, registry=registry)


@contextmanager
def benchmark_errors_to_http() -> Generator[None, None, None]:
    try:
        yield
    except UnknownBenchmarkError as error:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(error)) from error
