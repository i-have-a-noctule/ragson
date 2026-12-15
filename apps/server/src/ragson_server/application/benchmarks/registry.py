from ragson_server.application.benchmarks.schemas import BenchmarkInstallState
from ragson_server.infrastructure.catalogs.schemas import OfficialBenchmarkName


class BenchmarkInstallRegistry:
    def __init__(self) -> None:
        self._states: dict[OfficialBenchmarkName, BenchmarkInstallState] = {}

    def state_of(self, benchmark_id: OfficialBenchmarkName) -> BenchmarkInstallState | None:
        return self._states.get(benchmark_id)
