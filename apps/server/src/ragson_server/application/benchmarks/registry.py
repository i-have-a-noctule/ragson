import asyncio
from functools import partial

from pydantic import ValidationError

from ragson_sdk.core.progress import ProgressUpdate
from ragson_server.application.benchmarks.errors import BenchmarkError, BenchmarkInstallRunningError
from ragson_server.application.benchmarks.schemas import BenchmarkInstallState, BenchmarkInstallWork
from ragson_server.infrastructure.app_database.errors import AppDatabaseOperationError
from ragson_server.infrastructure.benchmarks.errors import BenchmarkDownloadError
from ragson_server.infrastructure.catalogs.schemas import OfficialBenchmarkName
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

INSTALL_FAILURES = (
    BenchmarkError,
    BenchmarkDownloadError,
    AppDatabaseOperationError,
    ValidationError,
    OSError,
)


class BenchmarkInstallRegistry:
    def __init__(self) -> None:
        self._states: dict[OfficialBenchmarkName, BenchmarkInstallState] = {}
        self._running_tasks: set[asyncio.Task[None]] = set()

    def state_of(self, benchmark_id: OfficialBenchmarkName) -> BenchmarkInstallState | None:
        return self._states.get(benchmark_id)

    def is_installing(self, benchmark_id: OfficialBenchmarkName) -> bool:
        state = self.state_of(benchmark_id)
        return state is not None and state.status == "installing"

    def start(self, benchmark_id: OfficialBenchmarkName, work: BenchmarkInstallWork) -> None:
        if self.is_installing(benchmark_id):
            raise BenchmarkInstallRunningError(benchmark_id=benchmark_id)
        self._states[benchmark_id] = BenchmarkInstallState(status="installing")
        task = asyncio.get_running_loop().create_task(self._run(benchmark_id, work))
        self._running_tasks.add(task)
        task.add_done_callback(self._running_tasks.discard)

    async def cancel_running(self) -> None:
        for task in self._running_tasks:
            task.cancel()
        await asyncio.gather(*self._running_tasks, return_exceptions=True)

    async def _run(self, benchmark_id: OfficialBenchmarkName, work: BenchmarkInstallWork) -> None:
        try:
            await work(partial(self._record_progress, benchmark_id))
        except INSTALL_FAILURES as error:
            self._states[benchmark_id] = BenchmarkInstallState(status="failed", error=str(error))
            logger.exception("benchmark_install_failed", benchmark_id=benchmark_id)
        finally:
            if self.is_installing(benchmark_id):
                self._states.pop(benchmark_id)

    def _record_progress(self, benchmark_id: OfficialBenchmarkName, update: ProgressUpdate) -> None:
        self._states[benchmark_id] = BenchmarkInstallState(status="installing", progress=update)
