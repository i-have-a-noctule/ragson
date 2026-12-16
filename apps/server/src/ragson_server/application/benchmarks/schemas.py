from collections.abc import Awaitable, Callable
from typing import Literal

from ragson_sdk.core.progress import ProgressListener, ProgressUpdate
from ragson_sdk.core.schemas import FrozenModel
from ragson_server.infrastructure.benchmarks.schemas import BenchmarkFiles
from ragson_server.infrastructure.catalogs.schemas import BenchmarkSpec

BenchmarkInstallStatus = Literal["installing", "failed"]


class BenchmarkInstallState(FrozenModel):
    status: BenchmarkInstallStatus
    progress: ProgressUpdate | None = None
    error: str | None = None


class BenchmarkInfo(BenchmarkSpec):
    installed: bool
    install: BenchmarkInstallState | None


BenchmarkDownloader = Callable[[BenchmarkSpec], BenchmarkFiles]
BenchmarkInstallWork = Callable[[ProgressListener], Awaitable[None]]
