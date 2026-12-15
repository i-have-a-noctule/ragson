from ragson_server.application.benchmarks.errors import UnknownBenchmarkError
from ragson_server.application.benchmarks.registry import BenchmarkInstallRegistry
from ragson_server.application.benchmarks.schemas import BenchmarkInfo
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.benchmark_catalog import BENCHMARK_CATALOG
from ragson_server.infrastructure.catalogs.schemas import BenchmarkSpec


def benchmark_spec(benchmark_id: str) -> BenchmarkSpec:
    spec = next((spec for spec in BENCHMARK_CATALOG if spec.benchmark_id == benchmark_id), None)
    if spec is None:
        raise UnknownBenchmarkError(benchmark_id=benchmark_id)
    return spec


class BenchmarkService:
    def __init__(self, *, settings: Settings, registry: BenchmarkInstallRegistry) -> None:
        self._settings = settings
        self._registry = registry

    def list(self) -> list[BenchmarkInfo]:
        return [self._info_of(spec) for spec in BENCHMARK_CATALOG]

    def _is_installed(self, spec: BenchmarkSpec) -> bool:
        return (self._settings.knowledge_bases_directory / spec.knowledge_base_id).is_dir()

    def _info_of(self, spec: BenchmarkSpec) -> BenchmarkInfo:
        return BenchmarkInfo(
            **spec.model_dump(),
            installed=self._is_installed(spec),
            install=self._registry.state_of(spec.benchmark_id),
        )
