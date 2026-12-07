from __future__ import annotations

import json
import threading
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import override

from fastapi.testclient import TestClient

from rag_sdk.chunking.schemas import RecursiveChunking
from rag_sdk.core.progress import ProgressListener, ProgressUpdate, ignore_progress
from rag_sdk.ingestion.errors import IngestionError
from rag_sdk.ingestion.pipeline import IngestionPipeline
from rag_sdk.ingestion.schemas import IngestionReport, IngestionRequest
from rag_sdk.language_models.errors import LanguageModelRequestError
from rag_sdk.language_models.schemas import CompletionRequest, CompletionResult
from rag_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME, FakeEmbeddingModel
from rag_sdk.testing.language_models import FakeLanguageModel
from rag_sdk.testing.vector_stores import FakeVectorStore
from rag_sdk.tracing.noop import NoopTracingRuntime
from rag_sdk.vector_stores.naming import collection_name_for
from rag_sdk.vector_stores.schemas import VectorCollection
from rag_server.api.experiments.dependencies import get_experiment_execution
from rag_server.api.knowledge_bases.dependencies import (
    get_index_build_pipeline,
    get_preview_embedding_model,
    get_requested_ingestion_pipeline,
)
from rag_server.api.rag.dependencies import (
    get_batch_job_execution,
    get_execution_components,
    get_execution_evaluator,
)
from rag_server.application.indexes.service import index_id_for
from rag_server.application.providers.schemas import ResolvedProviders
from rag_server.composition import (
    get_graph_store,
    get_ingestion_pipeline,
    get_settings,
    get_tracing,
    get_vector_store,
)
from rag_server.infrastructure.app_database.schemas import ExperimentSummary, StoredExperiment
from rag_server.main import create_app
from tests.conftest import (
    DEMO_HYBRID_CONCEPT_PATH,
    DEMO_KNOWLEDGE_BASE_ID,
    TestHarness,
    build_harness,
    install_app_overrides,
    write_demo_bundle,
)

DEMO_QUERY = "¿Qué es la búsqueda híbrida en RAG?"
JOB_POLL_INTERVAL_SECONDS = 0.05
HELD_PIPELINE_POLL_SECONDS = 0.05
LOCAL_CONNECTION_ID = "builtin:local"
BGE_M3_MODEL_ID = "BAAI/bge-m3"
BGE_M3_SELECTION = {"connection_id": LOCAL_CONNECTION_ID, "model": BGE_M3_MODEL_ID}
ALL_STRATEGIES = [
    "simple",
    "hybrid_bm25",
    "hybrid_bm25_rerank",
    "evidence_judge",
    "knowledge_graph",
    "multi_query",
    "agentic",
]


def make_client(
    knowledge_bases_directory: Path,
    harness: TestHarness | None = None,
    pipeline: IngestionPipeline | None = None,
) -> tuple[TestClient, TestHarness]:
    harness = harness or build_harness(knowledge_bases_directory)
    pipeline = pipeline or harness.pipeline()
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: harness.settings
    app.dependency_overrides[get_vector_store] = lambda: harness.vector_store
    app.dependency_overrides[get_graph_store] = lambda: harness.graph_store
    app.dependency_overrides[get_execution_components] = lambda: harness.components
    app.dependency_overrides[get_execution_evaluator] = lambda: harness.evaluator
    app.dependency_overrides[get_batch_job_execution] = lambda: harness.batch_execution
    app.dependency_overrides[get_experiment_execution] = lambda: harness.batch_execution
    app.dependency_overrides[get_requested_ingestion_pipeline] = lambda: pipeline
    app.dependency_overrides[get_index_build_pipeline] = lambda: pipeline
    app.dependency_overrides[get_preview_embedding_model] = lambda: harness.embedding_model
    app.dependency_overrides[get_ingestion_pipeline] = lambda embedding, infrastructure: pipeline
    install_app_overrides(app, harness)
    app.dependency_overrides[get_tracing] = NoopTracingRuntime
    return TestClient(app), harness


def wait_for_job_completion(client: TestClient, job_id: str, timeout_seconds: float = 10.0) -> dict:
    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        job = client.get(f"/rag/batch/{job_id}").json()
        if job["status"] in ("completed", "failed"):
            return job
        time.sleep(JOB_POLL_INTERVAL_SECONDS)
    raise TimeoutError(f"job {job_id} did not finish in {timeout_seconds}s")


def wait_for_knowledge_base_sync(client: TestClient, timeout_seconds: float = 10.0) -> dict:
    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        health = client.get("/health").json()
        if health["knowledge_bases"] != "syncing":
            return health
        time.sleep(JOB_POLL_INTERVAL_SECONDS)
    raise TimeoutError(f"the knowledge base sync did not finish in {timeout_seconds}s")


def wait_for_index_builds(
    client: TestClient, knowledge_base_id: str, timeout_seconds: float = 10.0
) -> list[dict]:
    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        indexes = client.get(f"/knowledge-bases/{knowledge_base_id}/indexes").json()
        if all(index["status"] != "building" for index in indexes):
            return indexes
        time.sleep(JOB_POLL_INTERVAL_SECONDS)
    raise TimeoutError(f"index builds of {knowledge_base_id} did not finish")


class FailingPipeline(IngestionPipeline):
    @override
    def ingest(
        self, request: IngestionRequest, *, progress: ProgressListener = ignore_progress
    ) -> IngestionReport:
        raise IngestionError("stores unreachable")


def make_failing_pipeline(harness: TestHarness) -> IngestionPipeline:
    working_pipeline = harness.pipeline()
    failing_pipeline = FailingPipeline.__new__(FailingPipeline)
    failing_pipeline.__dict__.update(working_pipeline.__dict__)
    return failing_pipeline


def test_health_reports_ok_then_degraded_when_vector_store_down(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path)
    degraded_harness = build_harness(tmp_path)
    degraded_harness.vector_store.reachable = False
    degraded_client, _ = make_client(tmp_path, harness=degraded_harness)

    with client:
        healthy = client.get("/health")
    with degraded_client:
        degraded = degraded_client.get("/health")

    assert healthy.status_code == 200
    assert healthy.json() == {
        "status": "ok",
        "vector_store": True,
        "database": True,
        "graph_store": True,
        "knowledge_bases": "skipped",
    }
    assert degraded.json() == {
        "status": "degraded",
        "vector_store": False,
        "database": True,
        "graph_store": True,
        "knowledge_bases": "skipped",
    }


class UnreachableVectorStore(FakeVectorStore):
    """A store whose server went away after the client connected."""

    @override
    def _describe_collection(self, collection: str) -> VectorCollection | None:
        raise ConnectionError("Connection refused")


def test_a_store_outage_after_connecting_is_service_unavailable(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path, vector_store=UnreachableVectorStore())
    client, _ = make_client(tmp_path, harness=harness)

    with client:
        listing = client.get("/knowledge-bases")
        execution = client.post(
            "/rag/execute",
            json={
                "query": "hybrid search",
                "strategy": "simple",
                "knowledge_base_ids": [DEMO_KNOWLEDGE_BASE_ID],
            },
        )

    assert listing.status_code == 503
    assert execution.status_code == 503
    assert "the store is unavailable" in execution.json()["detail"]
    assert "Connection refused" not in execution.json()["detail"]


def test_ingest_then_listing_status_and_incremental_reingest(tmp_path):
    write_demo_bundle(tmp_path / "demo_kb")
    client, _ = make_client(tmp_path)
    with client:
        report = client.post("/knowledge-bases/demo_kb/ingest").json()
        assert report["concepts"] == 4
        assert report["chunks_upserted"] > 0
        assert report["edges_skipped_broken"] == 1
        assert report["embedding_model"] == "fake-embeddings"

        listing = client.get("/knowledge-bases").json()
        assert [knowledge_base["id"] for knowledge_base in listing] == ["demo_kb"]
        assert listing[0]["ingested"] is True
        assert listing[0]["documents"] == report["concepts"]
        assert listing[0]["chunks"] == report["chunks_upserted"]
        assert listing[0]["last_ingestion_error"] is None

        status = client.get("/knowledge-bases/demo_kb/status").json()
        assert status["chunker"] == "markdown_headings"
        assert status["last_report"]["concepts"] == 4

        second_report = client.post("/knowledge-bases/demo_kb/ingest").json()
        assert second_report["chunks_upserted"] == 0
        assert second_report["chunks_unchanged"] == report["chunks_upserted"]


def test_invalid_requests_are_rejected_with_precise_status_codes(tmp_path):
    write_demo_bundle(tmp_path / "demo_kb")
    client, _ = make_client(tmp_path)
    with client:
        assert client.post("/knowledge-bases/missing/ingest").status_code == 404
        unknown_chunker = client.post(
            "/knowledge-bases/demo_kb/ingest", json={"chunking": {"chunker": "nope"}}
        )
        assert unknown_chunker.status_code == 422

        not_ingested = client.post(
            "/rag/execute",
            json={"query": "q", "strategy": "simple", "knowledge_base_ids": ["demo_kb"]},
        )
        assert not_ingested.status_code == 409

        unknown_knowledge_base = client.post(
            "/rag/execute",
            json={"query": "q", "strategy": "simple", "knowledge_base_ids": ["missing"]},
        )
        assert unknown_knowledge_base.status_code == 404

        client.post("/knowledge-bases/demo_kb/ingest")
        unbuilt_index = client.post(
            "/rag/execute",
            json={
                "query": DEMO_QUERY,
                "strategy": "hybrid_bm25",
                "knowledge_base_ids": ["demo_kb"],
                "index_id": "recursive-1000-200",
            },
        )
        assert unbuilt_index.status_code == 409
        assert "recursive-1000-200" in unbuilt_index.json()["detail"]

        rejected_embedding = client.post(
            "/rag/execute",
            json={
                "query": DEMO_QUERY,
                "strategy": "simple",
                "knowledge_base_ids": ["demo_kb"],
                "embedding": "nope",
            },
        )
        assert rejected_embedding.status_code == 422


def test_execute_returns_rag_result_over_http(tmp_path):
    write_demo_bundle(tmp_path / "demo_kb")
    client, _ = make_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        response = client.post(
            "/rag/execute",
            json={
                "query": DEMO_QUERY,
                "strategy": "hybrid_bm25",
                "knowledge_base_ids": ["demo_kb"],
            },
        )

    assert response.status_code == 200, response.text
    execution = response.json()
    assert execution["strategy"] == "hybrid_bm25"
    assert execution["answer"]
    assert execution["chunks"]
    assert execution["trace"]
    assert execution["token_usage"]["model_calls"] >= 1
    assert all(0.0 <= chunk["score"] <= 1.0 for chunk in execution["chunks"])
    assert all("signals" in chunk and "concept" in chunk for chunk in execution["chunks"])
    assert execution["latency_ms"] >= 0


class UnreachableLanguageModel(FakeLanguageModel):
    @override
    def _complete(self, request: CompletionRequest) -> CompletionResult:
        raise LanguageModelRequestError("upstream unavailable")


def test_execute_maps_upstream_llm_failure_to_bad_gateway(tmp_path):
    write_demo_bundle(tmp_path / "demo_kb")

    harness = build_harness(tmp_path, language_model=UnreachableLanguageModel())
    client, _ = make_client(tmp_path, harness=harness)

    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        response = client.post(
            "/rag/execute",
            json={
                "query": DEMO_QUERY,
                "strategy": "simple",
                "knowledge_base_ids": ["demo_kb"],
            },
        )

    assert response.status_code == 502
    assert "upstream unavailable" in response.json()["detail"]


def test_batch_job_completes_with_all_strategies(tmp_path):
    write_demo_bundle(tmp_path / "demo_kb")
    client, _ = make_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        submit_response = client.post(
            "/rag/batch",
            json={
                "query": DEMO_QUERY,
                "knowledge_base_ids": ["demo_kb"],
                "strategies": ALL_STRATEGIES,
            },
        )
        assert submit_response.status_code == 202
        job_id = submit_response.json()["job_id"]

        job = wait_for_job_completion(client, job_id)
        assert job["status"] == "completed", job
        assert [run["strategy"] for run in job["runs"]] == ALL_STRATEGIES
        assert all(run["status"] == "done" for run in job["runs"]), job["runs"]
        assert all(run["index_id"] == "default" for run in job["runs"])
        assert job["runs"][0]["result"]["answer"]


def test_batch_concept_filter_limits_every_run_to_matching_concepts(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path)
    retrieval_strategies = ["simple", "hybrid_bm25", "knowledge_graph", "multi_query"]
    with client:
        client.post(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/ingest")
        submit_response = client.post(
            "/rag/batch",
            json={
                "query": DEMO_QUERY,
                "knowledge_base_ids": [DEMO_KNOWLEDGE_BASE_ID],
                "strategies": retrieval_strategies,
                "concept_filter": {"tags": ["retrieval"], "exclude_stale": True},
            },
        )
        assert submit_response.status_code == 202
        job = wait_for_job_completion(client, submit_response.json()["job_id"])

    assert job["status"] == "completed", job
    assert all(run["status"] == "done" for run in job["runs"]), job["runs"]
    for run in job["runs"]:
        answered_paths = {chunk["concept_path"] for chunk in run["result"]["chunks"]}
        assert answered_paths == {DEMO_HYBRID_CONCEPT_PATH}, run["strategy"]


def test_batch_rejects_a_concept_filter_without_constraints(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path)
    with client:
        response = client.post(
            "/rag/batch",
            json={
                "query": DEMO_QUERY,
                "knowledge_base_ids": [DEMO_KNOWLEDGE_BASE_ID],
                "strategies": ["simple"],
                "concept_filter": {},
            },
        )

    assert response.status_code == 422
    assert "at least one constraint" in response.text


def test_startup_bootstrap_ingests_without_manual_post(tmp_path):
    write_demo_bundle(tmp_path / "demo_kb")
    harness = build_harness(tmp_path, bootstrap_on_startup=True)
    client, _ = make_client(tmp_path, harness=harness)

    with client:
        health = wait_for_knowledge_base_sync(client)
        listing = client.get("/knowledge-bases").json()
        assert health["knowledge_bases"] == "ready"
        assert listing[0]["ingested"] is True
        assert listing[0]["chunks"] > 0

        response = client.post(
            "/rag/execute",
            json={"query": DEMO_QUERY, "strategy": "simple", "knowledge_base_ids": ["demo_kb"]},
        )
        assert response.status_code == 200, response.text
        assert response.json()["answer"]


def test_startup_bootstrap_failure_does_not_crash_app_and_records_error(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path, bootstrap_on_startup=True)
    client, _ = make_client(tmp_path, harness=harness, pipeline=make_failing_pipeline(harness))

    with client:
        health = wait_for_knowledge_base_sync(client)
        listing = client.get("/knowledge-bases").json()

    assert health["status"] == "ok"
    assert health["knowledge_bases"] == "failed"
    assert listing[0]["ingested"] is False
    assert listing[0]["last_ingestion_error"] == "stores unreachable"


class HeldPipeline(IngestionPipeline):
    release: threading.Event

    @override
    def ingest(
        self, request: IngestionRequest, *, progress: ProgressListener = ignore_progress
    ) -> IngestionReport:
        while not self.release.wait(timeout=HELD_PIPELINE_POLL_SECONDS):
            progress(ProgressUpdate(step="chunking", done=0, total=1))
        return super().ingest(request, progress=progress)


def make_held_pipeline(harness: TestHarness) -> HeldPipeline:
    working_pipeline = harness.pipeline()
    held_pipeline = HeldPipeline.__new__(HeldPipeline)
    held_pipeline.__dict__.update(working_pipeline.__dict__)
    held_pipeline.release = threading.Event()
    return held_pipeline


def test_api_answers_while_the_startup_bootstrap_runs(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path, bootstrap_on_startup=True)
    held_pipeline = make_held_pipeline(harness)
    client, _ = make_client(tmp_path, harness=harness, pipeline=held_pipeline)

    with client:
        health_during_sync = client.get("/health").json()
        held_pipeline.release.set()
        health_after_sync = wait_for_knowledge_base_sync(client)

    assert health_during_sync["knowledge_bases"] == "syncing"
    assert health_after_sync["knowledge_bases"] == "ready"


def test_shutdown_stops_the_startup_bootstrap_before_it_writes(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path, bootstrap_on_startup=True)
    client, _ = make_client(tmp_path, harness=harness, pipeline=make_held_pipeline(harness))

    with client:
        assert client.get("/health").json()["knowledge_bases"] == "syncing"

    assert client.app.state.knowledge_base_bootstrap.state == "syncing"
    assert harness.vector_store.collections == {}


def test_failed_ingest_surfaces_error_and_clears_after_successful_reingest(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    working_pipeline = harness.pipeline()
    client, _ = make_client(tmp_path, harness=harness, pipeline=make_failing_pipeline(harness))

    with client:
        assert client.post("/knowledge-bases/demo_kb/ingest").status_code == 409
        status = client.get("/knowledge-bases/demo_kb/status").json()
        assert status["last_ingestion_error"] == "stores unreachable"

        client.app.dependency_overrides[get_requested_ingestion_pipeline] = lambda: working_pipeline
        assert client.post("/knowledge-bases/demo_kb/ingest").status_code == 200
        listing = client.get("/knowledge-bases").json()
        assert listing[0]["ingested"] is True
        assert listing[0]["last_ingestion_error"] is None


def make_embedding_aware_client(
    tmp_path: Path, mocker
) -> tuple[TestClient, dict[str, TestHarness]]:
    default_harness = build_harness(tmp_path)
    local_harness = build_harness(
        tmp_path,
        embedding_model=FakeEmbeddingModel(BGE_M3_MODEL_ID),
        vector_store=default_harness.vector_store,
        graph_store=default_harness.graph_store,
        language_model=default_harness.language_model,
        judge_language_model=default_harness.judge_language_model,
    )
    harnesses = {FAKE_EMBEDDINGS_MODEL_NAME: default_harness, BGE_M3_MODEL_ID: local_harness}
    pipelines = {model: harness.pipeline() for model, harness in harnesses.items()}
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: default_harness.settings
    app.dependency_overrides[get_vector_store] = lambda: default_harness.vector_store
    app.dependency_overrides[get_graph_store] = lambda: default_harness.graph_store
    app.dependency_overrides[get_ingestion_pipeline] = lambda embedding, infrastructure: pipelines[
        embedding.model
    ]
    app.dependency_overrides[get_tracing] = NoopTracingRuntime
    install_app_overrides(app, default_harness)

    def harness_for(resolved: ResolvedProviders) -> TestHarness:
        return harnesses[resolved.key.embedding.model]

    mocker.patch(
        "rag_server.api.rag.dependencies.get_strategy_components",
        side_effect=lambda resolved: harness_for(resolved).components,
    )
    mocker.patch(
        "rag_server.api.rag.dependencies.get_answer_evaluator",
        side_effect=lambda resolved: harness_for(resolved).evaluator,
    )
    mocker.patch(
        "rag_server.api.knowledge_bases.dependencies.get_ingestion_pipeline",
        side_effect=lambda embedding_key, infrastructure_key: pipelines[embedding_key.model],
    )
    mocker.patch("rag_server.api.knowledge_bases.dependencies.get_active_infrastructure_key")
    return TestClient(app), harnesses


def test_embedding_selection_ingests_distinct_collection_and_scopes_requests(tmp_path, mocker):
    write_demo_bundle(tmp_path / "demo_kb")
    client, harnesses = make_embedding_aware_client(tmp_path, mocker)
    with client:
        default_report = client.post("/knowledge-bases/demo_kb/ingest").json()
        local_report = client.post(
            "/knowledge-bases/demo_kb/ingest", json={"embedding": BGE_M3_SELECTION}
        ).json()

        assert default_report["embedding_model"] == FAKE_EMBEDDINGS_MODEL_NAME
        assert local_report["embedding_model"] == BGE_M3_MODEL_ID

        # Retrieval works against whichever collection the request selects.
        for embedding_selection in (None, BGE_M3_SELECTION):
            request_body: dict[str, object] = {
                "query": DEMO_QUERY,
                "strategy": "simple",
                "knowledge_base_ids": ["demo_kb"],
            }
            if embedding_selection:
                request_body["providers"] = {"embedding": embedding_selection}
            response = client.post("/rag/execute", json=request_body)
            assert response.status_code == 200, response.text
            assert response.json()["chunks"]

        # Listing/status report the manifest matching the requested embedding model.
        default_listing = client.get("/knowledge-bases").json()
        assert default_listing[0]["ingested"] is True
        assert default_listing[0]["embedding_model"] == FAKE_EMBEDDINGS_MODEL_NAME
        local_listing = client.get(
            "/knowledge-bases",
            params={
                "embedding_connection_id": LOCAL_CONNECTION_ID,
                "embedding_model": BGE_M3_MODEL_ID,
            },
        ).json()
        assert local_listing[0]["ingested"] is True
        assert local_listing[0]["embedding_model"] == BGE_M3_MODEL_ID

        vector_store = harnesses[FAKE_EMBEDDINGS_MODEL_NAME].vector_store
        default_collection = collection_name_for("demo_kb", FAKE_EMBEDDINGS_MODEL_NAME)
        local_collection = collection_name_for("demo_kb", BGE_M3_MODEL_ID)
        assert len(vector_store.chunks_in(default_collection)) == default_report["chunks_upserted"]
        assert len(vector_store.chunks_in(local_collection)) == local_report["chunks_upserted"]


def test_execute_with_uningested_embedding_selection_returns_409(tmp_path, mocker):
    write_demo_bundle(tmp_path / "demo_kb")
    client, _ = make_embedding_aware_client(tmp_path, mocker)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")

        response = client.post(
            "/rag/execute",
            json={
                "query": DEMO_QUERY,
                "strategy": "simple",
                "knowledge_base_ids": ["demo_kb"],
                "providers": {"embedding": BGE_M3_SELECTION},
            },
        )
        assert response.status_code == 409


def test_index_variants_build_alongside_default_and_run_as_experiment_matrix(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path)
    recursive_chunking = {"chunker": "recursive", "chunk_size": 120, "chunk_overlap": 20}
    sentence_chunking = {"chunker": "sentence", "sentences_per_chunk": 2, "sentence_overlap": 0}
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        recursive_build = client.post(
            "/knowledge-bases/demo_kb/indexes", json={"chunking": recursive_chunking}
        )
        assert recursive_build.status_code == 202, recursive_build.text
        assert recursive_build.json()["index_id"] == "recursive-120-20"
        wait_for_index_builds(client, DEMO_KNOWLEDGE_BASE_ID)
        sentence_build = client.post(
            "/knowledge-bases/demo_kb/indexes", json={"chunking": sentence_chunking}
        )
        assert sentence_build.json()["index_id"] == "sentence-2-0"
        indexes = wait_for_index_builds(client, DEMO_KNOWLEDGE_BASE_ID)

        assert [index["index_id"] for index in indexes] == [
            "default",
            "recursive-120-20",
            "sentence-2-0",
        ]
        assert all(index["status"] == "ready" and index["chunks"] > 0 for index in indexes)
        recursive_index = indexes[1]
        assert recursive_index["chunking"] == {**recursive_chunking, "include_breadcrumb": False}
        assert recursive_index["average_chunk_characters"] <= 120

        submit_response = client.post(
            "/rag/batch",
            json={
                "query": DEMO_QUERY,
                "knowledge_base_ids": ["demo_kb"],
                "strategies": ["simple", "hybrid_bm25"],
                "index_ids": ["default", "recursive-120-20", "sentence-2-0"],
            },
        )
        assert submit_response.json()["total"] == 6
        job = wait_for_job_completion(client, submit_response.json()["job_id"])

        assert job["status"] == "completed", job
        assert [(run["strategy"], run["index_id"]) for run in job["runs"]] == [
            ("simple", "default"),
            ("simple", "recursive-120-20"),
            ("simple", "sentence-2-0"),
            ("hybrid_bm25", "default"),
            ("hybrid_bm25", "recursive-120-20"),
            ("hybrid_bm25", "sentence-2-0"),
        ]
        assert all(run["status"] == "done" for run in job["runs"]), job["runs"]
        assert all(run["result"]["index_id"] == run["index_id"] for run in job["runs"])
        recursive_passages = job["runs"][1]["result"]["chunks"]
        assert all(len(passage["text"]) <= 120 for passage in recursive_passages)

        assert client.delete("/knowledge-bases/demo_kb/indexes/default").status_code == 409
        assert client.delete("/knowledge-bases/demo_kb/indexes/missing").status_code == 404
        assert client.delete("/knowledge-bases/demo_kb/indexes/sentence-2-0").status_code == 204
        remaining = client.get("/knowledge-bases/demo_kb/indexes").json()
        assert [index["index_id"] for index in remaining] == ["default", "recursive-120-20"]


SENTENCE_CHUNKING = {"chunker": "sentence", "sentences_per_chunk": 2, "sentence_overlap": 0}
WHOLE_DOCUMENT_CHUNKING = {"chunker": "whole_doc"}


def build_index_variants(client: TestClient, *chunkings: dict) -> list[str]:
    client.post(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/ingest")
    index_ids = []
    for chunking in chunkings:
        build = client.post(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes", json={"chunking": chunking}
        )
        assert build.status_code == 202, build.text
        index_ids.append(build.json()["index_id"])
        wait_for_index_builds(client, DEMO_KNOWLEDGE_BASE_ID)
    return index_ids


def test_batch_delete_removes_every_index_variant(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path)
    with client:
        index_ids = build_index_variants(client, SENTENCE_CHUNKING, WHOLE_DOCUMENT_CHUNKING)
        response = client.post(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes/batch-delete",
            json={"index_ids": index_ids},
        )
        remaining = client.get(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes").json()

    assert response.status_code == 200, response.text
    assert response.json() == {"deleted": index_ids, "failures": []}
    assert [index["index_id"] for index in remaining] == ["default"]


def test_batch_delete_refuses_the_default_and_unknown_indexes(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path)
    indexes_path = f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes"
    with client:
        [sentence_index_id] = build_index_variants(client, SENTENCE_CHUNKING)
        single_default = client.delete(f"{indexes_path}/default")
        single_missing = client.delete(f"{indexes_path}/missing")
        response = client.post(
            f"{indexes_path}/batch-delete",
            json={"index_ids": ["default", "missing", sentence_index_id]},
        )
        remaining = client.get(indexes_path).json()

    assert response.status_code == 200, response.text
    assert response.json() == {
        "deleted": [sentence_index_id],
        "failures": [
            {"id": "default", "detail": single_default.json()["detail"]},
            {"id": "missing", "detail": single_missing.json()["detail"]},
        ],
    }
    assert [index["index_id"] for index in remaining] == ["default"]


def test_batch_delete_rejects_an_empty_index_list_or_a_partial_embedding(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path)
    batch_delete_path = f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes/batch-delete"
    with client:
        empty = client.post(batch_delete_path, json={"index_ids": []})
        partial_embedding = client.post(
            batch_delete_path, json={"index_ids": ["default"], "embedding_model": "fake"}
        )
        unknown_knowledge_base = client.post(
            "/knowledge-bases/unknown_kb/indexes/batch-delete", json={"index_ids": ["default"]}
        )

    assert empty.status_code == 422
    assert partial_embedding.status_code == 422
    assert unknown_knowledge_base.status_code == 404


def test_replacing_default_index_survives_incremental_reingest(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path)
    whole_document_chunking = {"chunker": "whole_doc"}
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        replace_response = client.post(
            "/knowledge-bases/demo_kb/indexes",
            json={"chunking": whole_document_chunking, "replace_default": True},
        )
        assert replace_response.json()["index_id"] == "default"
        indexes = wait_for_index_builds(client, DEMO_KNOWLEDGE_BASE_ID)
        assert indexes[0]["chunking"] == {**whole_document_chunking, "include_breadcrumb": False}
        assert indexes[0]["chunks"] == 4

        reingest_report = client.post("/knowledge-bases/demo_kb/ingest").json()

        assert reingest_report["chunker"] == "whole_doc"
        assert reingest_report["chunks_upserted"] == 0


def test_chunking_preview_pages_through_every_document_without_touching_the_store(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, harness = make_client(tmp_path)
    recursive_chunking = {"chunker": "recursive", "chunk_size": 100, "chunk_overlap": 20}
    with client:
        first_page = client.post(
            "/knowledge-bases/demo_kb/chunking-preview",
            json={"chunking": recursive_chunking, "documents_per_page": 3},
        )
        assert first_page.status_code == 200, first_page.text
        first_page = first_page.json()
        assert (first_page["page"], first_page["page_count"], first_page["total_documents"]) == (
            1,
            2,
            4,
        )
        assert [document["concept_path"] for document in first_page["documents"]] == [
            "concepts/bm25.md",
            "concepts/hybrid.md",
            "concepts/orphan.md",
        ]
        page_chunks = [
            chunk for document in first_page["documents"] for chunk in document["chunks"]
        ]
        assert all(chunk["characters"] <= 100 for chunk in page_chunks)
        assert all(chunk["characters"] == len(chunk["text"]) for chunk in page_chunks)

        summary = first_page["knowledge_base_summary"]
        assert summary["documents"] == 4
        assert summary["chunks"] > len(page_chunks)
        assert sum(bucket["chunks"] for bucket in summary["size_buckets"]) == summary["chunks"]

        last_page = client.post(
            "/knowledge-bases/demo_kb/chunking-preview",
            json={"chunking": recursive_chunking, "documents_per_page": 3, "page": 9},
        ).json()
        assert last_page["page"] == 2
        assert [document["concept_path"] for document in last_page["documents"]] == [
            "concepts/reranking.md"
        ]

        semantic_page = client.post(
            "/knowledge-bases/demo_kb/chunking-preview",
            json={"chunking": {"chunker": "semantic"}, "documents_per_page": 2},
        ).json()
        assert len(semantic_page["documents"]) == 2
        assert semantic_page["knowledge_base_summary"] is None

        assert (
            client.post(
                "/knowledge-bases/missing/chunking-preview", json={"chunking": recursive_chunking}
            ).status_code
            == 404
        )

    assert harness.vector_store.list_collections() == ()


def wait_for_experiment(
    client: TestClient, experiment_id: str, timeout_seconds: float = 20.0
) -> dict:
    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        experiment = client.get(f"/experiments/{experiment_id}").json()
        if experiment["status"] in ("completed", "failed"):
            return experiment
        time.sleep(JOB_POLL_INTERVAL_SECONDS)
    raise TimeoutError(f"experiment {experiment_id} did not finish in {timeout_seconds}s")


DEMO_DATASET_CASE = {
    "question": DEMO_QUERY,
    "expected_answer": "concepts/hybrid.md",
    "category": "concepts",
    "expected_source_paths": ["concepts/hybrid.md", "concepts/absent.md"],
}


def write_demo_dataset(datasets_directory: Path) -> None:
    datasets_directory.mkdir(parents=True, exist_ok=True)
    dataset = {
        "dataset_id": "demo",
        "name": "Demo questions",
        "knowledge_base_ids": ["demo_kb"],
        "cases": [
            {"case_id": "hybrid", **DEMO_DATASET_CASE},
            {
                "case_id": "dog",
                "question": "What is the name of the CFO's dog?",
                "expected_answer": "Not covered by the knowledge base",
            },
        ],
    }
    (datasets_directory / "demo.json").write_text(json.dumps(dataset), encoding="utf-8")


def demo_experiment_request(**overrides: object) -> dict[str, object]:
    return {
        "name": "Demo comparison",
        "dataset_id": "demo",
        "knowledge_base_id": "demo_kb",
        "strategies": ["simple"],
        **overrides,
    }


def test_batch_runs_carry_reference_free_evaluations(tmp_path):
    write_demo_bundle(tmp_path / "demo_kb")
    client, _ = make_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        job_id = client.post(
            "/rag/batch",
            json={
                "query": DEMO_QUERY,
                "knowledge_base_ids": ["demo_kb"],
                "strategies": ["simple", "hybrid_bm25", "knowledge_graph"],
            },
        ).json()["job_id"]
        job = wait_for_job_completion(client, job_id)

    evaluations = [run["evaluation"] for run in job["runs"]]
    assert all(evaluation is not None for evaluation in evaluations), job["runs"]
    assert all(
        {gate["name"] for gate in evaluation["gates"]}
        == {"unsupported_figures", "hallucination_detector", "retrieval_answer_mismatch"}
        for evaluation in evaluations
    )
    assert all(
        "cross_strategy_agreement" in evaluation["reference_free_metrics"]
        for evaluation in evaluations
    )
    assert all(evaluation["reference_metrics"] == {} for evaluation in evaluations)


def test_experiment_scores_every_case_and_builds_scorecards(tmp_path):
    write_demo_bundle(tmp_path / "demo_kb")
    write_demo_dataset(tmp_path / "datasets")
    harness = build_harness(tmp_path, evaluation_datasets_directory=tmp_path / "datasets")
    client, _ = make_client(tmp_path, harness=harness)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        submission = client.post(
            "/experiments",
            json=demo_experiment_request(
                strategies=["simple", "hybrid_bm25"], baseline_strategy="simple"
            ),
        )
        assert submission.status_code == 202, submission.text
        experiment = wait_for_experiment(client, submission.json()["experiment_id"])
        summaries = client.get("/experiments").json()

    assert experiment["status"] == "completed", experiment
    assert experiment["knowledge_base_id"] == "demo_kb"
    assert experiment["dataset_name"] == "Demo questions"
    assert experiment["correctness_judge_configured"] is True
    assert [case_result["case"]["case_id"] for case_result in experiment["cases"]] == [
        "hybrid",
        "dog",
    ]
    assert [case_result["category"] for case_result in experiment["cases"]] == ["concepts", None]
    assert experiment["cases"][0]["case"]["expected_source_paths"] == ["concepts/hybrid.md"]
    first_run = experiment["cases"][0]["runs"][0]
    assert first_run["evaluation"]["reference_metrics"]["source_recall"] is not None
    second_case_run = experiment["cases"][1]["runs"][0]
    assert second_case_run["evaluation"]["reference_metrics"]["source_recall"] is None
    assert [(card["strategy"], card["index_id"]) for card in experiment["scorecards"]] == [
        ("simple", "default"),
        ("hybrid_bm25", "default"),
    ]
    assert experiment["scorecards"][0]["difference_from_baseline"] == {}
    assert "gate_pass_rate" in experiment["scorecards"][1]["difference_from_baseline"]
    assert experiment["calibration"]["labeled_answer_count"] == 4
    assert len(harness.correctness_judge.calls) == 4
    (summary,) = summaries
    assert summary["dataset_name"] == "Demo questions"
    assert summary["knowledge_base_id"] == "demo_kb"


def test_experiment_requests_are_validated(tmp_path):
    write_demo_bundle(tmp_path / "demo_kb")
    write_demo_dataset(tmp_path / "datasets")
    harness = build_harness(tmp_path, evaluation_datasets_directory=tmp_path / "datasets")
    client, _ = make_client(tmp_path, harness=harness)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        unassigned_dataset_id = client.post(
            "/datasets", json={"name": "Unassigned", "cases": [DEMO_DATASET_CASE]}
        ).json()["dataset_id"]
        empty_dataset_id = client.post(
            "/datasets", json={"name": "Empty", "knowledge_base_ids": ["demo_kb"]}
        ).json()["dataset_id"]
        unknown_dataset = client.post(
            "/experiments", json=demo_experiment_request(dataset_id="absent")
        )
        unknown_case = client.post(
            "/experiments", json=demo_experiment_request(case_ids=["missing"])
        )
        baseline_outside = client.post(
            "/experiments", json=demo_experiment_request(baseline_strategy="agentic")
        )
        not_assigned = client.post(
            "/experiments", json=demo_experiment_request(dataset_id=unassigned_dataset_id)
        )
        empty_selection = client.post(
            "/experiments", json=demo_experiment_request(dataset_id=empty_dataset_id)
        )
        unknown_knowledge_base = client.post(
            "/experiments", json=demo_experiment_request(knowledge_base_id="absent_kb")
        )
        unknown_experiment = client.get("/experiments/missing")

    assert unknown_dataset.status_code == 404
    assert unknown_case.status_code == 400
    assert "missing" in unknown_case.json()["detail"]
    assert baseline_outside.status_code == 422
    assert not_assigned.status_code == 409
    assert "not assigned" in not_assigned.json()["detail"]
    assert empty_selection.status_code == 409
    assert unknown_knowledge_base.status_code == 404
    assert unknown_experiment.status_code == 404


def test_experiments_compare_and_unreadable_payloads_are_gone(tmp_path):
    write_demo_bundle(tmp_path / "demo_kb")
    write_demo_dataset(tmp_path / "datasets")
    harness = build_harness(tmp_path, evaluation_datasets_directory=tmp_path / "datasets")
    client, _ = make_client(tmp_path, harness=harness)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        baseline_id = client.post("/experiments", json=demo_experiment_request()).json()[
            "experiment_id"
        ]
        wait_for_experiment(client, baseline_id)
        comparison_id = client.post(
            "/experiments", json=demo_experiment_request(name="Second run")
        ).json()["experiment_id"]
        wait_for_experiment(client, comparison_id)
        comparison = client.get(
            f"/experiments/{comparison_id}/comparison",
            params={"baseline_experiment_id": baseline_id},
        )
        legacy_summary = ExperimentSummary(
            experiment_id="legacy",
            name="Legacy",
            dataset_id="demo",
            strategies=("simple",),
            status="completed",
            created_at=datetime.now(UTC),
        )
        harness.app_database.experiments.save(
            StoredExperiment(
                summary=legacy_summary, payload_json='{"knowledge_base_ids": ["demo_kb"]}'
            )
        )
        unreadable = client.get("/experiments/legacy")
        listed = client.get("/experiments")

    assert comparison.status_code == 200, comparison.text
    assert comparison.json()["baseline"]["experiment_id"] == baseline_id
    assert [
        (difference["strategy"], difference["index_id"])
        for difference in comparison.json()["scorecard_differences"]
    ] == [("simple", "default")]
    assert unreadable.status_code == 410
    assert "cannot read" in unreadable.json()["detail"]
    assert listed.status_code == 200
    assert {summary["experiment_id"] for summary in listed.json()} == {
        baseline_id,
        comparison_id,
        "legacy",
    }


def test_finished_runs_are_saved_and_listed_in_history(tmp_path):
    write_demo_bundle(tmp_path / "demo_kb")
    client, _ = make_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        batch_job_id = client.post(
            "/rag/batch",
            json={
                "query": DEMO_QUERY,
                "knowledge_base_ids": ["demo_kb"],
                "strategies": ["simple", "hybrid_bm25", "knowledge_graph"],
            },
        ).json()["job_id"]
        wait_for_job_completion(client, batch_job_id)
        client.post(
            "/rag/execute",
            json={"query": DEMO_QUERY, "strategy": "simple", "knowledge_base_ids": ["demo_kb"]},
        )
        summaries = wait_for_history(client, expected_count=2)
        batch_record = client.get(f"/history/{batch_job_id}").json()
        single_id = next(s["execution_id"] for s in summaries if s["kind"] == "single")
        single_record = client.get(f"/history/{single_id}").json()
        missing = client.get("/history/missing")
        only_batches = client.get("/history", params={"kind": "batch"}).json()

    assert {summary["kind"] for summary in summaries} == {"batch", "single"}
    batch_summary = next(s for s in summaries if s["execution_id"] == batch_job_id)
    assert batch_summary["question"] == DEMO_QUERY
    assert batch_summary["run_count"] == 3
    assert batch_summary["scored_count"] == 3
    assert batch_record["batch"]["runs"][0]["evaluation"] is not None
    assert batch_record["evaluation"] is None
    assert single_record["single"]["result"]["strategy"] == "simple"
    assert single_record["single"]["evaluation"] is not None
    assert missing.status_code == 404
    assert [summary["execution_id"] for summary in only_batches] == [batch_job_id]


def wait_for_history(
    client: TestClient, expected_count: int, timeout_seconds: float = 10.0
) -> list:
    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        summaries = client.get("/history").json()
        if len(summaries) >= expected_count:
            return summaries
        time.sleep(JOB_POLL_INTERVAL_SECONDS)
    raise TimeoutError(f"history did not reach {expected_count} executions")


def test_breadcrumb_indexes_get_their_own_id():
    plain = RecursiveChunking(chunk_size=1000, chunk_overlap=200)
    with_breadcrumb = plain.model_copy(update={"include_breadcrumb": True})
    assert index_id_for(plain) == "recursive-1000-200"
    assert index_id_for(with_breadcrumb) == "recursive-1000-200-breadcrumb"
