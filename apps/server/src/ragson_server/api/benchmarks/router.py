from fastapi import APIRouter, Depends

from ragson_server.api.benchmarks.dependencies import get_benchmark_service
from ragson_server.application.benchmarks.schemas import BenchmarkInfo
from ragson_server.application.benchmarks.service import BenchmarkService

router = APIRouter(prefix="/benchmarks", tags=["benchmarks"])


@router.get("", response_model=list[BenchmarkInfo])
async def list_benchmarks(
    benchmarks: BenchmarkService = Depends(get_benchmark_service),
) -> list[BenchmarkInfo]:
    return benchmarks.list()
