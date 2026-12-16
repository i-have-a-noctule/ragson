from __future__ import annotations

import asyncio
import json
import threading
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import override
from unittest.mock import AsyncMock

from fastapi.testclient import TestClient

from ragson_sdk.chunking.schemas import (
    ChunkContextMode,
    MarkdownHeadingsChunking,
    ParentChildChunking,
    RecursiveChunking,
    SentenceWindowChunking,
)
from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.progress import ProgressListener, ProgressUpdate, ignore_progress
from ragson_sdk.evaluation.errors import AnswerJudgeError
from ragson_sdk.evaluation.schemas import AnswerJudgment, AnswerJudgmentRequest
from ragson_sdk.ingestion.errors import IngestionError, IngestionInterruptedError
from ragson_sdk.ingestion.index_options import (
    DocumentParserName,
    IndexOptions,
    VectorQuantization,
)
from ragson_sdk.ingestion.pipeline import IngestionPipeline
from ragson_sdk.ingestion.schemas import IngestionReport, IngestionRequest
from ragson_sdk.language_models.errors import LanguageModelRequestError
from ragson_sdk.language_models.schemas import CompletionRequest, CompletionResult
from ragson_sdk.tables.schemas import TabularStrategy
from ragson_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME, FakeEmbeddingModel
from ragson_sdk.testing.evaluation import FakeAnswerJudge
from ragson_sdk.testing.language_models import FakeLanguageModel
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.tracing.noop import NoopTracingRuntime
from ragson_sdk.vector_stores.errors import ChunkTooLargeError
from ragson_sdk.vector_stores.naming import collection_name_for
from ragson_sdk.vector_stores.schemas import CollectionManifest, VectorCollection
from ragson_server.api.experiments.dependencies import get_execution_for_selections
from ragson_server.api.knowledge_bases.dependencies import (
    get_index_build_pipeline,
    get_preview_embedding_model,
    get_requested_ingestion_pipeline,
)
from ragson_server.api.rag.dependencies import get_execution_components, get_execution_evaluator
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.indexes.service import index_id_for
from ragson_server.application.infrastructure.schemas import ResolvedInfrastructureKey
from ragson_server.application.jobs.schemas import BatchExecution
from ragson_server.application.providers.role_schemas import ProviderSelections
from ragson_server.application.providers.schemas import ResolvedProviders, ResolvedRoleKey
from ragson_server.composition import (
    get_graph_store,
    get_ingestion_pipeline,
    get_settings,
    get_tracing,
    get_vector_store,
)
from ragson_server.infrastructure.app_database.schemas import ExperimentSummary, StoredExperiment
from ragson_server.main import create_app
from tests.conftest import (
    DEMO_KNOWLEDGE_BASE_ID,
    FAKE_CONNECTION_ID,
    FAKE_STORES_USED,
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
FAKE_CHAT_SELECTION = {"connection_id": FAKE_CONNECTION_ID, "model": "fake-chat"}
OTHER_CHAT_SELECTION = {"connection_id": FAKE_CONNECTION_ID, "model": "other-chat"}
FAKE_EMBEDDING_SELECTION = {
    "connection_id": FAKE_CONNECTION_ID,
    "model": FAKE_EMBEDDINGS_MODEL_NAME,
}
ALL_STRATEGIES = [
    "simple",
    "hybrid_bm25",
    "hybrid_bm25_rerank",
    "evidence_judge",
    "knowledge_graph",
    "entity_graph",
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
    app.dependency_overrides[get_execution_for_selections] = lambda: (
        harness.execution_for_selections
    )
    app.dependency_overrides[get_requested_ingestion_pipeline] = lambda: pipeline
    app.dependency_overrides[get_index_build_pipeline] = lambda: pipeline
    app.dependency_overrides[get_preview_embedding_model] = lambda: harness.embedding_model
    app.dependency_overrides[get_ingestion_pipeline] = AsyncMock(return_value=pipeline)
    install_app_overrides(app, harness)
    app.dependency_overrides[get_tracing] = NoopTracingRuntime
    return TestClient(app), harness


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


def build_default_entity_graph(client: TestClient, timeout_seconds: float = 10.0) -> None:
    path = f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes/default/entity-graph"
    assert client.post(path, json={"extractor": "model"}).status_code == 202
    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        if client.get(path).json()["status"] == "ready":
            return
        time.sleep(JOB_POLL_INTERVAL_SECONDS)
    raise TimeoutError("the entity graph did not get ready")


class FailingPipeline(IngestionPipeline):
    @override
    async def ingest(
        self,
        request: IngestionRequest,
        *,
        progress: ProgressListener = ignore_progress,
        stop_requested: asyncio.Event | None = None,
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
        "lexical_store": True,
        "knowledge_bases": "skipped",
    }
    assert degraded.json() == {
        "status": "degraded",
        "vector_store": False,
        "database": True,
        "graph_store": True,
        "lexical_store": True,
        "knowledge_bases": "skipped",
    }


class UnreachableVectorStore(FakeVectorStore):
    """A store whose server went away after the client connected."""

    @override
    async def _describe_collection(self, collection: str) -> VectorCollection | None:
        raise ConnectionError("Connection refused")

    @override
    async def _read_manifest(self, collection: str) -> CollectionManifest | None:
        raise ConnectionError("Connection refused")


def test_a_built_in_knowledge_base_is_named_by_its_bundle_title(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    (tmp_path / DEMO_KNOWLEDGE_BASE_ID / "index.md").write_text(
        '---\nokf_version: "0.2"\ntitle: "Demo · Hybrid search"\n---\n', encoding="utf-8"
    )
    client, _ = make_client(tmp_path)

    with client:
        (listed,) = client.get("/knowledge-bases").json()

    assert listed["id"] == DEMO_KNOWLEDGE_BASE_ID
    assert listed["name"] == "Demo · Hybrid search"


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


class SizeLimitedVectorStore(FakeVectorStore):
    limit_bytes = 1_000_000

    @override
    def _ensure_accepts(self, chunk: Chunk) -> None:
        size_bytes = len(chunk.text.encode())
        if size_bytes > self.limit_bytes:
            raise ChunkTooLargeError(
                store="Limited store",
                chunk_id=chunk.chunk_id,
                concept_path=chunk.concept_path,
                size_bytes=size_bytes,
                limit_bytes=self.limit_bytes,
            )


def test_a_chunk_over_a_store_limit_is_explained_and_keeps_the_old_index(tmp_path):
    write_demo_bundle(tmp_path / "demo_kb")
    vector_store = SizeLimitedVectorStore()
    client, _ = make_client(tmp_path, harness=build_harness(tmp_path, vector_store=vector_store))

    with client:
        chunks = client.post("/knowledge-bases/demo_kb/ingest").json()["chunks_total"]
        vector_store.limit_bytes = 10
        rebuild = client.post("/knowledge-bases/demo_kb/ingest", params={"rebuild": True})
        status = client.get("/knowledge-bases/demo_kb/status").json()
        client.post("/knowledge-bases/demo_kb/indexes", json={"chunking": {"chunker": "whole_doc"}})
        failed_build = next(
            index for index in wait_for_index_builds(client, "demo_kb") if not index["is_default"]
        )

    assert rebuild.status_code == 409
    assert "Limited store stores at most 10 bytes per chunk" in rebuild.json()["detail"]
    assert status["last_ingestion_error"] == rebuild.json()["detail"]
    assert status["chunks"] == chunks
    assert failed_build["status"] == "failed"
    assert "Limited store stores at most 10 bytes per chunk" in failed_build["error"]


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
    async def _complete(self, request: CompletionRequest) -> CompletionResult:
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


def test_experiment_runs_every_strategy_as_a_contender(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        build_default_entity_graph(client)
        submission = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[contender(strategy) for strategy in ALL_STRATEGIES]
            ),
        )
        assert submission.status_code == 202, submission.text
        experiment = wait_for_experiment(client, submission.json()["experiment_id"])

    assert experiment["status"] == "completed", experiment
    assert experiment["stores_used"] == [
        store.model_dump(mode="json") for store in FAKE_STORES_USED
    ]
    for case_result in experiment["cases"]:
        runs = case_result["runs"]
        assert [run["strategy"] for run in runs] == ALL_STRATEGIES
        assert [run["contender_id"] for run in runs] == ALL_STRATEGIES
        assert all(run["status"] == "done" for run in runs), runs
        assert all(run["index_id"] == "default" for run in runs)
        assert runs[0]["result"]["answer"]
    prompt_versions = {
        contender["contender_id"]: contender["prompt_versions"]
        for contender in experiment["contenders"]
    }
    assert set(prompt_versions["simple"]) == {"answer.generate"}
    assert set(prompt_versions["hybrid_bm25_rerank"]) == {"answer.generate"}
    assert set(prompt_versions["evidence_judge"]) == {"answer.generate", "rerank.evidence_judge"}
    assert "agent.navigate" in prompt_versions["agentic"]
    for case_result in experiment["cases"]:
        for run in case_result["runs"]:
            assert run["result"]["prompt_versions"].items() <= (
                prompt_versions[run["contender_id"]].items()
            )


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
    async def ingest(
        self,
        request: IngestionRequest,
        *,
        progress: ProgressListener = ignore_progress,
        stop_requested: asyncio.Event | None = None,
    ) -> IngestionReport:
        while not self.release.is_set():
            if stop_requested is not None and stop_requested.is_set():
                raise IngestionInterruptedError(collection="demo")
            progress(ProgressUpdate(step="chunking", done=0, total=1))
            await asyncio.sleep(HELD_PIPELINE_POLL_SECONDS)
        return await super().ingest(request, progress=progress, stop_requested=stop_requested)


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

    async def pipeline_for(
        embedding_key: ResolvedRoleKey,
        _infrastructure_key: ResolvedInfrastructureKey,
        _leases: ClientLeases,
    ) -> IngestionPipeline:
        return pipelines[embedding_key.model]

    app = create_app()
    app.dependency_overrides[get_settings] = lambda: default_harness.settings
    app.dependency_overrides[get_vector_store] = lambda: default_harness.vector_store
    app.dependency_overrides[get_graph_store] = lambda: default_harness.graph_store
    app.dependency_overrides[get_ingestion_pipeline] = pipeline_for
    app.dependency_overrides[get_tracing] = NoopTracingRuntime
    install_app_overrides(app, default_harness)

    def harness_for(resolved: ResolvedProviders) -> TestHarness:
        return harnesses[resolved.key.embedding.model]

    mocker.patch(
        "ragson_server.api.rag.dependencies.get_strategy_components",
        side_effect=lambda resolved, _infrastructure_key, _leases: harness_for(resolved).components,
    )
    mocker.patch(
        "ragson_server.api.rag.dependencies.get_answer_evaluator",
        side_effect=lambda resolved: harness_for(resolved).evaluator,
    )
    mocker.patch(
        "ragson_server.api.knowledge_bases.dependencies.get_ingestion_pipeline",
        side_effect=pipeline_for,
    )
    mocker.patch("ragson_server.api.knowledge_bases.dependencies.get_active_infrastructure_key")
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

        # The last ingest of the default index made its model the default of the knowledge base.
        default_listing = client.get("/knowledge-bases").json()
        assert default_listing[0]["ingested"] is True
        assert default_listing[0]["embedding_model"] == BGE_M3_MODEL_ID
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


def test_index_variants_build_alongside_default_and_run_as_experiment_contenders(tmp_path):
    client, _ = make_experiment_client(tmp_path)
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
        assert recursive_index["chunking"] == {
            **recursive_chunking,
            "include_breadcrumb": False,
            "tabular_strategy": "table_profiles",
            "chunk_context": "none",
        }
        assert recursive_index["average_chunk_characters"] <= 120

        variant_contenders = [
            contender(f"{strategy}-{index_id}", strategy=strategy, index_id=index_id)
            for strategy in ("simple", "hybrid_bm25")
            for index_id in ("default", "recursive-120-20", "sentence-2-0")
        ]
        submission = client.post(
            "/experiments", json=demo_experiment_request(contenders=variant_contenders)
        )
        assert submission.status_code == 202, submission.text
        experiment = wait_for_experiment(client, submission.json()["experiment_id"])

        assert experiment["status"] == "completed", experiment
        runs = experiment["cases"][0]["runs"]
        assert [(run["strategy"], run["index_id"]) for run in runs] == [
            ("simple", "default"),
            ("simple", "recursive-120-20"),
            ("simple", "sentence-2-0"),
            ("hybrid_bm25", "default"),
            ("hybrid_bm25", "recursive-120-20"),
            ("hybrid_bm25", "sentence-2-0"),
        ]
        assert all(run["status"] == "done" for run in runs), runs
        assert all(run["result"]["index_id"] == run["index_id"] for run in runs)
        recursive_passages = runs[1]["result"]["chunks"]
        assert all(len(passage["text"]) <= 120 for passage in recursive_passages)
        assert len(experiment["scorecards"]) == len(variant_contenders)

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


def index_references(index_ids: list[str]) -> list[dict[str, str]]:
    return [
        {
            "index_id": index_id,
            "embedding_model": FAKE_EMBEDDINGS_MODEL_NAME,
            "vector_store_connection_id": FAKE_CONNECTION_ID,
        }
        for index_id in index_ids
    ]


def index_record_ids(index_ids: list[str]) -> list[str]:
    return [
        f"{FAKE_EMBEDDINGS_MODEL_NAME}#{index_id}@{FAKE_CONNECTION_ID}" for index_id in index_ids
    ]


def test_batch_delete_removes_every_index_variant(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path)
    with client:
        index_ids = build_index_variants(client, SENTENCE_CHUNKING, WHOLE_DOCUMENT_CHUNKING)
        response = client.post(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes/batch-delete",
            json={"indexes": index_references(index_ids)},
        )
        remaining = client.get(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes").json()

    assert response.status_code == 200, response.text
    assert response.json() == {"deleted": index_record_ids(index_ids), "failures": []}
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
            json={"indexes": index_references(["default", "missing", sentence_index_id])},
        )
        remaining = client.get(indexes_path).json()

    default_record_id, missing_record_id = index_record_ids(["default", "missing"])
    assert response.status_code == 200, response.text
    assert response.json() == {
        "deleted": index_record_ids([sentence_index_id]),
        "failures": [
            {"id": default_record_id, "detail": single_default.json()["detail"]},
            {"id": missing_record_id, "detail": single_missing.json()["detail"]},
        ],
    }
    assert [index["index_id"] for index in remaining] == ["default"]


def test_batch_delete_rejects_an_empty_list_a_repeated_index_or_a_missing_model(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path)
    batch_delete_path = f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes/batch-delete"
    with client:
        empty = client.post(batch_delete_path, json={"indexes": []})
        repeated = client.post(
            batch_delete_path, json={"indexes": index_references(["default", "default"])}
        )
        missing_model = client.post(batch_delete_path, json={"indexes": [{"index_id": "default"}]})
        unknown_knowledge_base = client.post(
            "/knowledge-bases/unknown_kb/indexes/batch-delete",
            json={"indexes": index_references(["default"])},
        )

    assert empty.status_code == 422
    assert repeated.status_code == 422
    assert missing_model.status_code == 422
    assert unknown_knowledge_base.status_code == 404


def test_batch_delete_removes_the_index_of_each_named_embedding_model(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path)
    indexes_path = f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes"
    with client:
        [sentence_index_id] = build_index_variants(client, SENTENCE_CHUNKING)
        response = client.post(
            f"{indexes_path}/batch-delete",
            json={
                "indexes": [
                    {
                        "index_id": sentence_index_id,
                        "embedding_model": "another-model",
                        "vector_store_connection_id": FAKE_CONNECTION_ID,
                    },
                    *index_references([sentence_index_id]),
                ]
            },
        )
        remaining = client.get(indexes_path, params={"every_embedding_model": True}).json()

    assert response.status_code == 200, response.text
    assert response.json()["deleted"] == index_record_ids([sentence_index_id])
    assert [index["index_id"] for index in remaining] == ["default"]
    assert remaining[0]["uses_current_embedding_model"] is True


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
        assert indexes[0]["chunking"] == {
            **whole_document_chunking,
            "include_breadcrumb": False,
            "tabular_strategy": "table_profiles",
            "chunk_context": "none",
        }
        assert indexes[0]["chunks"] == 4

        reingest_report = client.post("/knowledge-bases/demo_kb/ingest").json()

        assert reingest_report["chunker"] == "whole_doc"
        assert reingest_report["chunks_upserted"] == 0


async def test_chunking_preview_pages_through_every_document_without_touching_the_store(tmp_path):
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
        assert [document["chunks"] is None for document in semantic_page["outline"]] == [
            False,
            False,
            True,
            True,
        ]

        assert [document["concept_path"] for document in first_page["outline"]] == [
            "concepts/bm25.md",
            "concepts/hybrid.md",
            "concepts/orphan.md",
            "concepts/reranking.md",
        ]
        assert sum(document["chunks"] for document in first_page["outline"]) == summary["chunks"]

        one_document = client.post(
            "/knowledge-bases/demo_kb/chunking-preview",
            json={"chunking": recursive_chunking, "concept_path": "concepts/orphan.md"},
        ).json()
        assert [document["concept_path"] for document in one_document["documents"]] == [
            "concepts/orphan.md"
        ]
        assert (one_document["page"], one_document["page_count"]) == (3, 4)
        assert one_document["documents_per_page"] == 1

        assert (
            client.post(
                "/knowledge-bases/demo_kb/chunking-preview",
                json={"chunking": recursive_chunking, "concept_path": "concepts/absent.md"},
            ).status_code
            == 404
        )

        assert (
            client.post(
                "/knowledge-bases/missing/chunking-preview", json={"chunking": recursive_chunking}
            ).status_code
            == 404
        )

    assert await harness.vector_store.list_collections() == ()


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


DEMO_TESTSET_CASE = {
    "question": DEMO_QUERY,
    "expected_answer": "concepts/hybrid.md",
    "category": "concepts",
    "expected_source_paths": ["concepts/hybrid.md", "concepts/absent.md"],
}


def write_demo_testset(testsets_directory: Path) -> None:
    testsets_directory.mkdir(parents=True, exist_ok=True)
    testset = {
        "testset_id": "demo",
        "name": "Demo questions",
        "knowledge_base_ids": ["demo_kb"],
        "cases": [
            {"case_id": "hybrid", **DEMO_TESTSET_CASE},
            {
                "case_id": "dog",
                "question": "What is the name of the CFO's dog?",
                "expected_answer": "Not covered by the knowledge base",
            },
        ],
    }
    (testsets_directory / "demo.json").write_text(json.dumps(testset), encoding="utf-8")


def contender(contender_id: str, **fields: object) -> dict[str, object]:
    return {"contender_id": contender_id, "strategy": contender_id, **fields}


def demo_experiment_request(**overrides: object) -> dict[str, object]:
    return {
        "name": "Demo comparison",
        "testset_id": "demo",
        "knowledge_base_id": "demo_kb",
        "contenders": [contender("simple")],
        **overrides,
    }


def make_experiment_client(tmp_path: Path) -> tuple[TestClient, TestHarness]:
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    write_demo_testset(tmp_path / "testsets")
    harness = build_harness(tmp_path, evaluation_testsets_directory=tmp_path / "testsets")
    return make_client(tmp_path, harness=harness)


def test_experiment_runs_carry_reference_free_evaluations(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        experiment_id = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[contender("simple"), contender("hybrid_bm25")]
            ),
        ).json()["experiment_id"]
        experiment = wait_for_experiment(client, experiment_id)

    evaluations = [
        run["evaluation"] for case_result in experiment["cases"] for run in case_result["runs"]
    ]
    assert len(evaluations) == 4
    assert all(evaluation is not None for evaluation in evaluations), experiment["cases"]
    assert all(
        {gate["name"] for gate in evaluation["gates"]}
        == {"unsupported_figures", "hallucination_detector", "retrieval_answer_mismatch"}
        for evaluation in evaluations
    )
    assert all(
        "cross_strategy_agreement" in evaluation["reference_free_metrics"]
        for evaluation in evaluations
    )


def test_experiment_scores_every_case_and_builds_scorecards(tmp_path):
    client, harness = make_experiment_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        submission = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[contender("simple", name="Plain"), contender("hybrid_bm25")],
                baseline_contender_id="simple",
            ),
        )
        assert submission.status_code == 202, submission.text
        experiment = wait_for_experiment(client, submission.json()["experiment_id"])
        summaries = client.get("/experiments").json()

    assert experiment["status"] == "completed", experiment
    assert experiment["knowledge_base_id"] == "demo_kb"
    assert experiment["testset_name"] == "Demo questions"
    assert experiment["correctness_judge_configured"] is True
    assert experiment["baseline_contender_id"] == "simple"
    assert [
        (item["contender_id"], item["name"], item["strategy"], item["index_id"])
        for item in experiment["contenders"]
    ] == [("simple", "Plain", "simple", "default"), ("hybrid_bm25", None, "hybrid_bm25", "default")]
    assert [case_result["case"]["case_id"] for case_result in experiment["cases"]] == [
        "hybrid",
        "dog",
    ]
    assert [case_result["category"] for case_result in experiment["cases"]] == ["concepts", None]
    assert experiment["cases"][0]["case"]["expected_source_paths"] == ["concepts/hybrid.md"]
    first_run = experiment["cases"][0]["runs"][0]
    assert first_run["contender_id"] == "simple"
    assert first_run["evaluation"]["reference_metrics"]["source_recall"] is not None
    second_case_run = experiment["cases"][1]["runs"][0]
    assert second_case_run["evaluation"]["reference_metrics"]["source_recall"] is None
    assert [
        (card["contender_id"], card["strategy"], card["index_id"])
        for card in experiment["scorecards"]
    ] == [("simple", "simple", "default"), ("hybrid_bm25", "hybrid_bm25", "default")]
    assert experiment["scorecards"][0]["difference_from_baseline"] == {}
    assert "gate_pass_rate" in experiment["scorecards"][1]["difference_from_baseline"]
    assert experiment["calibration"]["labeled_answer_count"] == 4
    assert len(harness.answer_judge.calls) == 4
    assert experiment["judge"] == {
        "model": "fake-answer-judge",
        "prompt_version": "fake-prompt",
        "judged_answer_count": 4,
        "cost_usd": None,
        "evaluator_cost_usd": None,
    }
    assert experiment["scorecards"][0]["metrics"]["latency_ms"]["total_count"] == 2
    (summary,) = summaries
    assert summary["testset_name"] == "Demo questions"
    assert summary["knowledge_base_id"] == "demo_kb"
    assert summary["strategies"] == ["simple", "hybrid_bm25"]
    assert summary["contender_names"] == ["Plain", "Hybrid BM25 · default"]


def test_a_sweep_of_one_strategy_gives_each_contender_its_own_scorecard(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        submission = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[
                    contender("top-k-1", strategy="simple", parameters={"simple": {"top_k": 1}}),
                    contender("top-k-3", strategy="simple", parameters={"simple": {"top_k": 3}}),
                ]
            ),
        )
        assert submission.status_code == 202, submission.text
        experiment = wait_for_experiment(client, submission.json()["experiment_id"])
        summaries = client.get("/experiments").json()

    assert experiment["status"] == "completed", experiment
    assert experiment["baseline_contender_id"] == "top-k-1"
    narrow_run, wide_run = experiment["cases"][0]["runs"]
    assert (narrow_run["contender_id"], wide_run["contender_id"]) == ("top-k-1", "top-k-3")
    assert len(narrow_run["result"]["chunks"]) == 1
    assert len(wide_run["result"]["chunks"]) > 1
    narrow_card, wide_card = experiment["scorecards"]
    assert (narrow_card["contender_id"], wide_card["contender_id"]) == ("top-k-1", "top-k-3")
    assert narrow_card["strategy"] == wide_card["strategy"] == "simple"
    assert narrow_card["difference_from_baseline"] == {}
    assert "gate_pass_rate" in wide_card["difference_from_baseline"]
    assert summaries[0]["strategies"] == ["simple"]


def test_a_contender_override_falls_back_to_the_shared_selection_role_by_role(tmp_path):
    client, harness = make_experiment_client(tmp_path)
    requested_selections: list[ProviderSelections] = []

    async def execution_for(
        selections: ProviderSelections, _vector_store_connection_id: str | None
    ) -> BatchExecution:
        requested_selections.append(selections)
        return await harness.batch_execution()

    client.app.dependency_overrides[get_execution_for_selections] = lambda: execution_for
    shared = {"llm": FAKE_CHAT_SELECTION, "embedding": FAKE_EMBEDDING_SELECTION}
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        submission = client.post(
            "/experiments",
            json=demo_experiment_request(
                providers=shared,
                contenders=[
                    contender("shared", strategy="simple"),
                    contender(
                        "own-llm", strategy="simple", providers={"llm": OTHER_CHAT_SELECTION}
                    ),
                    contender(
                        "same-llm", strategy="hybrid_bm25", providers={"llm": OTHER_CHAT_SELECTION}
                    ),
                ],
            ),
        )
        assert submission.status_code == 202, submission.text
        experiment = wait_for_experiment(client, submission.json()["experiment_id"])

    shared_contender, own_llm_contender, same_llm_contender = experiment["contenders"]
    assert shared_contender["provider_selections"]["llm"] == FAKE_CHAT_SELECTION
    assert own_llm_contender["provider_selections"]["llm"] == OTHER_CHAT_SELECTION
    assert own_llm_contender["provider_selections"]["embedding"] == FAKE_EMBEDDING_SELECTION
    assert own_llm_contender["provider_selections"]["decision"] is None
    assert same_llm_contender["provider_selections"] == own_llm_contender["provider_selections"]
    assert experiment["provider_selections"]["llm"] == FAKE_CHAT_SELECTION
    assert [selections.llm.model for selections in requested_selections if selections.llm] == [
        FAKE_CHAT_SELECTION["model"],
        OTHER_CHAT_SELECTION["model"],
    ]


def test_experiment_requests_are_validated(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        unassigned_testset_id = client.post(
            "/testsets", json={"name": "Unassigned", "cases": [DEMO_TESTSET_CASE]}
        ).json()["testset_id"]
        empty_testset_id = client.post(
            "/testsets", json={"name": "Empty", "knowledge_base_ids": ["demo_kb"]}
        ).json()["testset_id"]
        unknown_testset = client.post(
            "/experiments", json=demo_experiment_request(testset_id="absent")
        )
        unknown_case = client.post(
            "/experiments", json=demo_experiment_request(case_ids=["missing"])
        )
        unknown_baseline = client.post(
            "/experiments", json=demo_experiment_request(baseline_contender_id="agentic")
        )
        repeated_contender = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[contender("simple"), contender("simple", strategy="hybrid_bm25")]
            ),
        )
        contender_judge = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[contender("simple", providers={"decision": FAKE_CHAT_SELECTION})]
            ),
        )
        invalid_contender_id = client.post(
            "/experiments", json=demo_experiment_request(contenders=[contender("has space")])
        )
        no_contenders = client.post("/experiments", json=demo_experiment_request(contenders=[]))
        removed_fields = client.post(
            "/experiments", json=demo_experiment_request(strategies=["simple"])
        )
        not_assigned = client.post(
            "/experiments", json=demo_experiment_request(testset_id=unassigned_testset_id)
        )
        empty_selection = client.post(
            "/experiments", json=demo_experiment_request(testset_id=empty_testset_id)
        )
        unknown_knowledge_base = client.post(
            "/experiments", json=demo_experiment_request(knowledge_base_id="absent_kb")
        )
        unbuilt_index = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[contender("simple", index_id="recursive-1000-200")]
            ),
        )
        unknown_experiment = client.get("/experiments/missing")

    assert unknown_testset.status_code == 404
    assert unknown_case.status_code == 400
    assert "missing" in unknown_case.json()["detail"]
    assert unknown_baseline.status_code == 422
    assert "baseline_contender_id" in unknown_baseline.text
    assert repeated_contender.status_code == 422
    assert "unique" in repeated_contender.text
    assert contender_judge.status_code == 422
    assert "decision" in contender_judge.text
    assert invalid_contender_id.status_code == 422
    assert no_contenders.status_code == 422
    assert removed_fields.status_code == 422
    assert not_assigned.status_code == 409
    assert "not assigned" in not_assigned.json()["detail"]
    assert empty_selection.status_code == 409
    assert unknown_knowledge_base.status_code == 404
    assert unbuilt_index.status_code == 409
    assert "recursive-1000-200" in unbuilt_index.json()["detail"]
    assert unknown_experiment.status_code == 404


async def save_raw_experiment(harness: TestHarness, experiment_id: str, payload: object) -> None:
    summary = ExperimentSummary(
        experiment_id=experiment_id,
        name="Legacy",
        testset_id="demo",
        strategies=("simple",),
        status="completed",
        created_at=datetime.now(UTC),
    )
    await harness.app_database.experiments.save(
        StoredExperiment(summary=summary, payload_json=json.dumps(payload))
    )


async def test_experiments_compare_matching_contenders_and_refuse_unreadable_payloads(
    tmp_path,
):
    client, harness = make_experiment_client(tmp_path)
    narrow = {"simple": {"top_k": 1}}
    wide = {"simple": {"top_k": 3}}
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        baseline_id = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[
                    contender("narrow", strategy="simple", parameters=narrow),
                    contender("wide", strategy="simple", parameters=wide),
                ]
            ),
        ).json()["experiment_id"]
        wait_for_experiment(client, baseline_id)
        comparison_id = client.post(
            "/experiments",
            json=demo_experiment_request(
                name="Second run",
                contenders=[
                    contender("mine", strategy="simple", parameters=wide),
                    contender("hybrid", strategy="hybrid_bm25"),
                ],
            ),
        ).json()["experiment_id"]
        wait_for_experiment(client, comparison_id)
        comparison = client.get(
            f"/experiments/{comparison_id}/comparison",
            params={"baseline_experiment_id": baseline_id},
        )
        await save_raw_experiment(harness, "unreadable", {"knowledge_base_ids": ["demo_kb"]})
        unreadable = client.get("/experiments/unreadable")
        listed = client.get("/experiments")

    assert comparison.status_code == 200, comparison.text
    assert comparison.json()["baseline"]["experiment_id"] == baseline_id
    assert comparison.json()["judge_changed"] is False
    assert [
        (
            difference["contender_id"],
            difference["baseline_contender_id"],
            difference["strategy"],
            difference["index_id"],
        )
        for difference in comparison.json()["scorecard_differences"]
    ] == [("mine", "wide", "simple", "default")]
    assert comparison.json()["scorecard_differences"][0]["configuration_changed"] is False
    assert unreadable.status_code == 410
    assert "cannot read" in unreadable.json()["detail"]
    assert listed.status_code == 200
    assert {summary["experiment_id"] for summary in listed.json()} == {
        baseline_id,
        comparison_id,
        "unreadable",
    }


def test_breadcrumb_indexes_get_their_own_id():
    plain = RecursiveChunking(chunk_size=1000, chunk_overlap=200)
    with_breadcrumb = plain.model_copy(update={"include_breadcrumb": True})
    assert index_id_for(plain, IndexOptions()) == "recursive-1000-200"
    assert index_id_for(with_breadcrumb, IndexOptions()) == "recursive-1000-200-breadcrumb"
    rows = with_breadcrumb.model_copy(update={"tabular_strategy": TabularStrategy.ROWS_AS_TEXT})
    assert index_id_for(rows, IndexOptions()) == "recursive-1000-200-rows-breadcrumb"


def test_the_index_options_end_the_index_id():
    chunking = RecursiveChunking(chunk_size=1000, chunk_overlap=200, include_breadcrumb=True)
    every_option = IndexOptions(
        parser=DocumentParserName.VISION,
        parser_model="openai/GPT-5 mini",
        embedding_dimensions=512,
        quantization=VectorQuantization.INT8,
    )

    assert index_id_for(chunking, every_option) == (
        "recursive-1000-200-breadcrumb-parser-vision-openai-gpt-5-mini-dim-512-int8"
    )


def test_the_parent_strategies_name_their_indexes_by_their_sizes():
    assert index_id_for(ParentChildChunking(), IndexOptions()) == "parent-child-2000-400"
    assert index_id_for(SentenceWindowChunking(), IndexOptions()) == "sentence-window-3"


def test_a_contextual_index_puts_its_mode_before_the_breadcrumb():
    contextual = MarkdownHeadingsChunking(chunk_context=ChunkContextMode.CONTEXTUAL)
    with_breadcrumb = contextual.model_copy(update={"include_breadcrumb": True})

    assert index_id_for(contextual, IndexOptions()) == "markdown-headings-200-contextual"
    assert (
        index_id_for(with_breadcrumb, IndexOptions())
        == "markdown-headings-200-contextual-breadcrumb"
    )


def test_an_experiment_stores_its_own_parallel_runs(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        defaults = client.get("/experiments/execution-defaults").json()
        rejected_counts = [
            client.post(
                "/experiments", json=demo_experiment_request(max_concurrent_runs=count)
            ).status_code
            for count in (0, defaults["maximum_concurrent_runs"] + 1)
        ]
        submission = client.post(
            "/experiments", json=demo_experiment_request(max_concurrent_runs=3)
        )
        experiment = wait_for_experiment(client, submission.json()["experiment_id"])

    assert defaults == {
        "max_concurrent_runs": 8,
        "maximum_concurrent_runs": 16,
        "provider_max_attempts": 3,
        "maximum_provider_max_attempts": 10,
    }
    assert rejected_counts == [422, 422]
    assert experiment["status"] == "completed", experiment
    assert experiment["execution_tuning"]["max_concurrent_runs"] == 3


def test_an_experiment_stores_its_own_attempts_per_model_call(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        rejected = client.post(
            "/experiments", json=demo_experiment_request(provider_max_attempts=0)
        )
        submission = client.post(
            "/experiments", json=demo_experiment_request(provider_max_attempts=1)
        )
        experiment = wait_for_experiment(client, submission.json()["experiment_id"])

    assert rejected.status_code == 422
    assert experiment["status"] == "completed", experiment
    assert experiment["execution_tuning"]["provider_max_attempts"] == 1


class FailingAnswerJudge(FakeAnswerJudge):
    @override
    async def _judge(self, request: AnswerJudgmentRequest) -> AnswerJudgment:
        raise AnswerJudgeError("judge unavailable")


def run_demo_experiment(client: TestClient) -> dict:
    client.post("/knowledge-bases/demo_kb/ingest")
    experiment_id = client.post("/experiments", json=demo_experiment_request()).json()[
        "experiment_id"
    ]
    return wait_for_experiment(client, experiment_id)


async def test_a_rescore_evaluates_the_stored_answers_again(tmp_path):
    client, harness = make_experiment_client(tmp_path)
    with client:
        experiment = run_demo_experiment(client)
        judge_calls_after_run = len(harness.answer_judge.calls)
        rescore = client.post(f"/experiments/{experiment['experiment_id']}/rescore")
        rescored = wait_for_experiment(client, experiment["experiment_id"])
        stored = await harness.app_database.experiments.get(experiment["experiment_id"])

    assert rescore.status_code == 202, rescore.text
    assert rescore.json()["status"] == "running"
    assert rescored["status"] == "completed"
    assert rescored["rescored_at"] is not None
    assert rescored["rescore_error"] is None
    assert rescored["judge"]["judged_answer_count"] == 2
    assert len(harness.answer_judge.calls) == 2 * judge_calls_after_run
    assert "rescored_at" in stored.payload_json
    assert [case_result["runs"][0]["result"]["answer"] for case_result in rescored["cases"]] == [
        case_result["runs"][0]["result"]["answer"] for case_result in experiment["cases"]
    ]


def test_a_failed_rescore_keeps_the_stored_scores(tmp_path):
    client, harness = make_experiment_client(tmp_path)
    with client:
        experiment = run_demo_experiment(client)
        harness.answer_judge = FailingAnswerJudge()
        client.post(f"/experiments/{experiment['experiment_id']}/rescore")
        after_failure = wait_for_experiment(client, experiment["experiment_id"])

    assert after_failure["status"] == "completed"
    assert after_failure["rescored_at"] is None
    assert "judge failed on 2" in after_failure["rescore_error"]
    assert after_failure["cases"] == experiment["cases"]
    assert after_failure["scorecards"] == experiment["scorecards"]


def test_an_unknown_experiment_cannot_be_rescored(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        unknown = client.post("/experiments/missing/rescore")

    assert unknown.status_code == 404


def test_an_experiment_report_and_duel_read_the_stored_runs(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        experiment_id = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[
                    contender("narrow", strategy="simple", parameters={"simple": {"top_k": 1}}),
                    contender("hybrid", strategy="hybrid_bm25"),
                ]
            ),
        ).json()["experiment_id"]
        wait_for_experiment(client, experiment_id)
        report = client.get(f"/experiments/{experiment_id}/report", params={"tie_break": "cost"})
        pairing = {"first_contender_id": "narrow", "second_contender_id": "hybrid"}
        duel = client.get(f"/experiments/{experiment_id}/duel", params=pairing)
        self_duel = client.get(
            f"/experiments/{experiment_id}/duel",
            params={"first_contender_id": "narrow", "second_contender_id": "narrow"},
        )
        unknown_contender = client.get(
            f"/experiments/{experiment_id}/duel",
            params={"first_contender_id": "narrow", "second_contender_id": "missing"},
        )
        unknown_experiment = client.get("/experiments/missing/report")

    assert report.status_code == 200, report.text
    body = report.json()
    assert body["status"] == "completed"
    assert body["tie_break"] == "cost"
    assert body["progress"]["finished_runs"] == body["progress"]["total_runs"] > 0
    assert {row["contender_id"] for row in body["verdict"]["rows"]} == {"narrow", "hybrid"}
    assert set(body["frontiers"]) == {"cost", "latency"}
    assert duel.status_code == 200, duel.text
    assert duel.json()["shared"] + sum(
        1 for case in duel.json()["cases"] if case["winner"] == "not_judged"
    ) == len(duel.json()["cases"])
    assert self_duel.status_code == 400
    assert unknown_contender.status_code == 400
    assert unknown_experiment.status_code == 404


def test_the_first_missing_index_in_index_order_is_the_one_reported(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        response = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[
                    contender("simple", index_id="zeta-missing"),
                    contender("hybrid_bm25", index_id="alpha-missing"),
                ]
            ),
        )

    assert response.status_code == 409
    assert "alpha-missing" in response.json()["detail"]


def test_the_audit_of_one_run_lists_its_stages_and_unknown_runs_are_not_found(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        experiment_id = client.post(
            "/experiments",
            json=demo_experiment_request(contenders=[contender("hybrid", strategy="hybrid_bm25")]),
        ).json()["experiment_id"]
        experiment = wait_for_experiment(client, experiment_id)
        case_id = experiment["cases"][0]["case"]["case_id"]
        audit = client.get(f"/experiments/{experiment_id}/cases/{case_id}/runs/hybrid/audit")
        detail_run = client.get(f"/experiments/{experiment_id}").json()["cases"][0]["runs"][0]
        unknown_contender = client.get(
            f"/experiments/{experiment_id}/cases/{case_id}/runs/missing/audit"
        )
        unknown_case = client.get(f"/experiments/{experiment_id}/cases/missing/runs/hybrid/audit")

    assert audit.status_code == 200, audit.text
    body = audit.json()
    assert body["contender_name"]
    assert [stage["kind"] for stage in body["stages"]] == [
        "query",
        "retrieve",
        "retrieve",
        "fuse",
        "prompt",
        "answer",
    ]
    assert detail_run["result"]["audit"] == []
    assert unknown_contender.status_code == 404
    assert unknown_case.status_code == 404


def test_a_contender_in_search_tool_mode_answers_through_the_tool_prompt(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        experiment_id = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[
                    contender(
                        "tool",
                        strategy="simple",
                        parameters={"simple": {"context_delivery": "search_tool"}},
                    )
                ]
            ),
        ).json()["experiment_id"]
        experiment = wait_for_experiment(client, experiment_id)
        case_id = experiment["cases"][0]["case"]["case_id"]
        audit = client.get(f"/experiments/{experiment_id}/cases/{case_id}/runs/tool/audit")

    assert experiment["status"] == "completed", experiment
    prompts = [
        stage["prompt"]["prompt_name"] for stage in audit.json()["stages"] if stage["prompt"]
    ]
    assert prompts == ["answer.search_tool"]


def test_a_contender_keeps_its_answer_approach_after_the_prompt_is_deleted(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        prompt_id = client.post(
            "/prompts", json={"name": "Legal tone", "text": "Answer like a contract clerk."}
        ).json()["prompt_id"]
        experiment_id = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[
                    contender(
                        "simple",
                        answer_approach={"source": "saved", "approach_id": prompt_id},
                    ),
                    contender("direct", strategy="simple"),
                ]
            ),
        ).json()["experiment_id"]
        wait_for_experiment(client, experiment_id)
        client.delete(f"/prompts/{prompt_id}")
        experiment = client.get(f"/experiments/{experiment_id}").json()
        refused = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[
                    contender(
                        "simple", answer_approach={"source": "saved", "approach_id": prompt_id}
                    )
                ]
            ),
        )

    saved_contender, direct_contender = experiment["contenders"]
    assert saved_contender["answer_approach"]["text"] == "Answer like a contract clerk."
    assert direct_contender["answer_approach"]["approach_id"] == "direct"
    assert refused.status_code == 422
    assert "pick another answer approach" in refused.json()["detail"]


def test_a_contender_searches_only_inside_its_retrieval_scope(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        client.post("/knowledge-bases/demo_kb/ingest")
        experiment_id = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[
                    contender(
                        "inside", strategy="simple", concept_filter={"root_folders": ["concepts"]}
                    ),
                    contender(
                        "outside", strategy="simple", concept_filter={"root_folders": ["nowhere"]}
                    ),
                ]
            ),
        ).json()["experiment_id"]
        experiment = wait_for_experiment(client, experiment_id)
        vocabulary = client.get("/knowledge-bases/demo_kb/vocabulary")

    runs = {run["contender_id"]: run for run in experiment["cases"][0]["runs"]}
    inside_paths = [chunk["concept_path"] for chunk in runs["inside"]["result"]["chunks"]]
    assert inside_paths
    assert all(path.startswith("concepts/") for path in inside_paths)
    assert runs["outside"]["result"]["chunks"] == []
    contenders = {item["contender_id"]: item for item in experiment["contenders"]}
    assert contenders["inside"]["concept_filter"]["root_folders"] == ["concepts"]
    assert vocabulary.status_code == 200
    assert "concepts" in vocabulary.json()["root_folders"]
