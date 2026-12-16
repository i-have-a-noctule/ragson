from functools import partial
from pathlib import Path

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.cancellation import finish_before_cancel
from ragson_sdk.core.progress import ProgressListener, ProgressUpdate
from ragson_server.application.benchmarks.errors import (
    BenchmarkAlreadyInstalledError,
    UnknownBenchmarkError,
)
from ragson_server.application.benchmarks.installation import (
    knowledge_base_folder,
    publish_benchmark,
    read_benchmark_testset,
    staging_folder,
    unpack_bundle,
)
from ragson_server.application.benchmarks.registry import BenchmarkInstallRegistry
from ragson_server.application.benchmarks.schemas import BenchmarkDownloader, BenchmarkInfo
from ragson_server.application.knowledge_base_drafts.storage import (
    knowledge_base_origin,
    remove_directory,
)
from ragson_server.application.knowledge_bases.schemas import KnowledgeBaseOrigin
from ragson_server.application.testsets.service import TestsetService
from ragson_server.config import Settings
from ragson_server.infrastructure.app_database.base import AppDatabaseOpener
from ragson_server.infrastructure.catalogs.benchmark_catalog import BENCHMARK_CATALOG
from ragson_server.infrastructure.catalogs.schemas import BenchmarkSpec
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

INSTALL_STEPS = ("downloading", "unpacking", "publishing", "seeding_testset")


def benchmark_spec(benchmark_id: str) -> BenchmarkSpec:
    spec = next((spec for spec in BENCHMARK_CATALOG if spec.benchmark_id == benchmark_id), None)
    if spec is None:
        raise UnknownBenchmarkError(benchmark_id=benchmark_id)
    return spec


def _report_step(progress: ProgressListener, step: str) -> None:
    progress(ProgressUpdate(step=step, done=INSTALL_STEPS.index(step), total=len(INSTALL_STEPS)))


class BenchmarkService:
    def __init__(
        self,
        *,
        settings: Settings,
        registry: BenchmarkInstallRegistry,
        download: BenchmarkDownloader,
        open_app_database: AppDatabaseOpener,
    ) -> None:
        self._settings = settings
        self._registry = registry
        self._download = download
        self._open_app_database = open_app_database

    async def list(self) -> list[BenchmarkInfo]:
        return [
            self._info_of(spec, installed=await self._is_installed(spec))
            for spec in BENCHMARK_CATALOG
        ]

    async def install(self, benchmark_id: str) -> BenchmarkInfo:
        spec = benchmark_spec(benchmark_id)
        if await self._is_installed(spec) or self._holds_another_knowledge_base(spec):
            raise BenchmarkAlreadyInstalledError(
                benchmark_id=spec.benchmark_id, knowledge_base_id=spec.knowledge_base_id
            )
        self._registry.start(spec.benchmark_id, partial(self._install, spec))
        return self._info_of(spec, installed=False)

    def _is_published(self, spec: BenchmarkSpec) -> bool:
        return knowledge_base_folder(spec, self._settings).is_dir()

    def _holds_another_knowledge_base(self, spec: BenchmarkSpec) -> bool:
        is_benchmark = (
            knowledge_base_origin(spec.knowledge_base_id, self._settings)
            is KnowledgeBaseOrigin.BENCHMARK
        )
        return self._is_published(spec) and not is_benchmark

    # An install that stopped after its publish (a server stop, a crash) left the knowledge base
    # without its test set; it reads as not installed, so Install creates only the test set.
    async def _is_installed(self, spec: BenchmarkSpec) -> bool:
        if not self._is_published(spec):
            return False
        async with self._open_app_database() as app_database:
            return await app_database.testsets.contains(spec.knowledge_base_id)

    def _info_of(self, spec: BenchmarkSpec, *, installed: bool) -> BenchmarkInfo:
        return BenchmarkInfo(
            **spec.model_dump(),
            installed=installed,
            install=self._registry.state_of(spec.benchmark_id),
        )

    async def _install(self, spec: BenchmarkSpec, progress: ProgressListener) -> None:
        staging = staging_folder(spec, self._settings)
        try:
            await self._install_through(spec, staging, progress)
        finally:
            await run_blocking(BlockingPool.FILES_AND_CPU, remove_directory, staging)

    async def _install_through(
        self, spec: BenchmarkSpec, staging: Path, progress: ProgressListener
    ) -> None:
        _report_step(progress, "downloading")
        files = await run_blocking(BlockingPool.LONG_JOB, self._download, spec)
        testset_file = await run_blocking(
            BlockingPool.FILES_AND_CPU, read_benchmark_testset, spec, files.testset
        )
        if not self._is_published(spec):
            _report_step(progress, "unpacking")
            await run_blocking(BlockingPool.LONG_JOB, unpack_bundle, spec, files.archive, staging)
            _report_step(progress, "publishing")
            await finish_before_cancel(
                run_blocking(
                    BlockingPool.FILES_AND_CPU, publish_benchmark, spec, staging, self._settings
                )
            )
        _report_step(progress, "seeding_testset")
        async with self._open_app_database() as app_database:
            testsets = TestsetService(
                store=app_database.testsets,
                knowledge_bases_directory=self._settings.knowledge_bases_directory,
            )
            await testsets.install_benchmark_testset(testset_file, spec.knowledge_base_id)
        logger.info(
            "benchmark_installed",
            benchmark_id=spec.benchmark_id,
            knowledge_base_id=spec.knowledge_base_id,
            case_count=len(testset_file.cases),
        )
