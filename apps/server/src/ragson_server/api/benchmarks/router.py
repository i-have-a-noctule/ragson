from fastapi import APIRouter, Depends, status

from ragson_server.api.benchmarks.dependencies import (
    benchmark_errors_to_http,
    get_benchmark_service,
)
from ragson_server.application.benchmarks.schemas import BenchmarkInfo
from ragson_server.application.benchmarks.service import BenchmarkService
from ragson_server.logging_config import get_logger

router = APIRouter(prefix="/benchmarks", tags=["benchmarks"])
logger = get_logger(__name__)


@router.get("", response_model=list[BenchmarkInfo])
async def list_benchmarks(
    benchmarks: BenchmarkService = Depends(get_benchmark_service),
) -> list[BenchmarkInfo]:
    return await benchmarks.list()


@router.post(
    "/{benchmark_id}/install", status_code=status.HTTP_202_ACCEPTED, response_model=BenchmarkInfo
)
async def install_benchmark(
    benchmark_id: str, benchmarks: BenchmarkService = Depends(get_benchmark_service)
) -> BenchmarkInfo:
    with benchmark_errors_to_http():
        started = await benchmarks.install(benchmark_id)
    logger.info("benchmark_install_started", benchmark_id=benchmark_id)
    return started
