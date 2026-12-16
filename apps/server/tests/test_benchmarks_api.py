from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

from ragson_server.application.benchmarks.registry import BenchmarkInstallRegistry
from ragson_server.composition import get_benchmark_installs
from tests.conftest import TestHarness
from tests.test_api_e2e import make_client


def benchmark_client(tmp_path: Path) -> tuple[TestClient, TestHarness]:
    client, harness = make_client(tmp_path / "knowledge_bases")
    assert isinstance(client.app, FastAPI)
    registry = BenchmarkInstallRegistry()
    client.app.dependency_overrides[get_benchmark_installs] = lambda: registry
    return client, harness


def test_the_catalog_lists_both_benchmarks_as_not_installed(tmp_path):
    client, _harness = benchmark_client(tmp_path)

    response = client.get("/benchmarks")

    assert response.status_code == 200
    rows = {row["benchmark_id"]: row for row in response.json()}
    assert set(rows) == {"multihop_rag", "frames"}
    assert rows["multihop_rag"]["knowledge_base_id"] == "benchmark_multihop_rag"
    assert rows["multihop_rag"]["case_count"] == 2556
    assert all(row["installed"] is False and row["install"] is None for row in rows.values())


def test_an_unknown_benchmark_is_not_found(tmp_path):
    client, _harness = benchmark_client(tmp_path)

    response = client.post("/benchmarks/squad/install")

    assert response.status_code == 404


def test_an_installed_benchmark_is_not_installed_again(tmp_path):
    client, harness = benchmark_client(tmp_path)
    (harness.settings.knowledge_bases_directory / "benchmark_multihop_rag").mkdir(parents=True)

    response = client.post("/benchmarks/multihop_rag/install")

    assert response.status_code == 409
