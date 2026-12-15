import asyncio
import io
import json
import tarfile
from functools import partial
from pathlib import Path

import pytest

from ragson_sdk.core.progress import ProgressListener
from ragson_server.application.benchmarks.errors import (
    BenchmarkAlreadyInstalledError,
    BenchmarkInstallRunningError,
)
from ragson_server.application.benchmarks.registry import BenchmarkInstallRegistry
from ragson_server.application.benchmarks.service import BenchmarkService
from ragson_server.application.knowledge_base_drafts.storage import knowledge_base_origin
from ragson_server.application.knowledge_bases.schemas import KnowledgeBaseOrigin
from ragson_server.infrastructure.benchmarks.schemas import BenchmarkFiles
from ragson_server.infrastructure.catalogs.schemas import BenchmarkSpec, OfficialBenchmarkName
from tests.conftest import TestHarness, build_harness

KNOWLEDGE_BASE_ID = "benchmark_frames"
WAIT_STEP_SECONDS = 0.01
WAIT_LIMIT_SECONDS = 5.0
BUNDLE_FILES = {
    "index.md": '---\nokf_version: "0.3"\ntitle: "FRAMES"\n---\n\n# FRAMES\n',
    "wikipedia/harriet-lane.md": "---\ntype: reference\ntitle: Harriet Lane\n---\nFirst Lady.\n",
}
TESTSET = {
    "testset_id": KNOWLEDGE_BASE_ID,
    "name": "FRAMES",
    "knowledge_base_ids": [KNOWLEDGE_BASE_ID],
    "cases": [
        {
            "case_id": "frames-0001",
            "question": "Who acted as First Lady for James Buchanan?",
            "expected_answer": "Harriet Lane",
            "category": "Multiple constraints",
            "expected_source_paths": ["wikipedia/harriet-lane.md"],
        }
    ],
}


def write_archive(archive_path: Path, files: dict[str, str]) -> None:
    with tarfile.open(archive_path, "w:gz") as archive:
        for member_name, text in files.items():
            encoded = text.encode()
            member = tarfile.TarInfo(member_name)
            member.size = len(encoded)
            archive.addfile(member, io.BytesIO(encoded))


class FakeBenchmarkDownloader:
    def __init__(self, directory: Path, bundle_files: dict[str, str]) -> None:
        self.files = BenchmarkFiles(
            archive=directory / "knowledge_base.tar.gz", testset=directory / "testset.json"
        )
        directory.mkdir(parents=True, exist_ok=True)
        write_archive(self.files.archive, bundle_files)
        self.files.testset.write_text(json.dumps(TESTSET), encoding="utf-8")

    def __call__(self, spec: BenchmarkSpec) -> BenchmarkFiles:
        return self.files


def benchmark_service(
    harness: TestHarness, downloader: FakeBenchmarkDownloader
) -> tuple[BenchmarkService, BenchmarkInstallRegistry]:
    registry = BenchmarkInstallRegistry()
    service = BenchmarkService(
        settings=harness.settings,
        registry=registry,
        download=downloader,
        open_app_database=harness.open_app_database,
    )
    return service, registry


async def wait_for_install(registry: BenchmarkInstallRegistry) -> None:
    async with asyncio.timeout(WAIT_LIMIT_SECONDS):
        while registry.is_installing(OfficialBenchmarkName.FRAMES):
            await asyncio.sleep(WAIT_STEP_SECONDS)


async def test_an_install_publishes_the_knowledge_base_and_creates_its_testset(tmp_path):
    harness = build_harness(tmp_path / "knowledge_bases")
    service, registry = benchmark_service(
        harness, FakeBenchmarkDownloader(tmp_path / "downloads", BUNDLE_FILES)
    )

    await service.install("frames")
    await wait_for_install(registry)

    assert registry.state_of(OfficialBenchmarkName.FRAMES) is None
    assert knowledge_base_origin(KNOWLEDGE_BASE_ID, harness.settings) is (
        KnowledgeBaseOrigin.BENCHMARK
    )
    assert (harness.settings.knowledge_bases_directory / KNOWLEDGE_BASE_ID / "index.md").is_file()
    testset = await harness.app_database.testsets.get(KNOWLEDGE_BASE_ID)
    assert testset.source == "benchmark"
    assert [case.case_id for case in testset.cases] == ["frames-0001"]
    frames_info = next(info for info in await service.list() if info.benchmark_id == "frames")
    assert frames_info.installed is True
    with pytest.raises(BenchmarkAlreadyInstalledError):
        await service.install("frames")


async def test_an_archive_that_escapes_its_folder_fails_and_leaves_no_folder(tmp_path):
    harness = build_harness(tmp_path / "knowledge_bases")
    escaping_files = {**BUNDLE_FILES, "../escaped.md": "outside"}
    service, registry = benchmark_service(
        harness, FakeBenchmarkDownloader(tmp_path / "downloads", escaping_files)
    )

    await service.install("frames")
    await wait_for_install(registry)

    state = registry.state_of(OfficialBenchmarkName.FRAMES)
    assert state is not None and state.status == "failed"
    knowledge_bases_directory = harness.settings.knowledge_bases_directory
    assert not (knowledge_bases_directory / KNOWLEDGE_BASE_ID).exists()
    assert not list(knowledge_bases_directory.glob(".*"))
    assert not (knowledge_bases_directory.parent / "escaped.md").exists()


async def wait_for_release(release: asyncio.Event, progress: ProgressListener) -> None:
    await release.wait()


async def test_a_second_install_while_one_runs_is_refused():
    registry = BenchmarkInstallRegistry()
    release = asyncio.Event()

    registry.start(OfficialBenchmarkName.FRAMES, partial(wait_for_release, release))
    with pytest.raises(BenchmarkInstallRunningError):
        registry.start(OfficialBenchmarkName.FRAMES, partial(wait_for_release, release))
    release.set()
    await registry.cancel_running()


async def test_an_install_that_stopped_after_its_publish_creates_only_the_testset(tmp_path):
    harness = build_harness(tmp_path / "knowledge_bases")
    service, registry = benchmark_service(
        harness, FakeBenchmarkDownloader(tmp_path / "downloads", BUNDLE_FILES)
    )
    await service.install("frames")
    await wait_for_install(registry)
    await harness.app_database.testsets.delete(KNOWLEDGE_BASE_ID)
    frames_info = next(info for info in await service.list() if info.benchmark_id == "frames")
    assert frames_info.installed is False

    await service.install("frames")
    await wait_for_install(registry)

    assert registry.state_of(OfficialBenchmarkName.FRAMES) is None
    assert (await harness.app_database.testsets.get(KNOWLEDGE_BASE_ID)).source == "benchmark"
