import time
from pathlib import Path

from fastapi.testclient import TestClient

from rag_sdk.ingestion.schemas import IngestionRequest
from rag_sdk.testing.tracing import RecordingTracingRuntime
from rag_server.api.experiments.dependencies import get_experiment_execution
from rag_server.api.knowledge_bases.dependencies import get_requested_ingestion_pipeline
from rag_server.api.rag.dependencies import (
    get_batch_job_execution,
    get_execution_components,
    get_execution_evaluator,
)
from rag_server.composition import (
    get_graph_store,
    get_ingestion_pipeline,
    get_settings,
    get_tracing,
    get_vector_store,
)
from rag_server.main import create_app
from tests.conftest import (
    DEMO_KNOWLEDGE_BASE_ID,
    build_harness,
    install_app_overrides,
    write_demo_bundle,
)

SPANISH_QUERY = "¿Qué es la búsqueda híbrida en RAG?"


def make_client(tmp_path: Path, runtime: RecordingTracingRuntime) -> TestClient:
    harness = build_harness(tmp_path, tracing=runtime)
    pipeline = harness.pipeline()
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: harness.settings
    app.dependency_overrides[get_vector_store] = lambda: harness.vector_store
    app.dependency_overrides[get_graph_store] = lambda: harness.graph_store
    app.dependency_overrides[get_execution_components] = lambda: harness.components
    app.dependency_overrides[get_execution_evaluator] = lambda: harness.evaluator
    app.dependency_overrides[get_batch_job_execution] = lambda: harness.batch_execution
    app.dependency_overrides[get_experiment_execution] = lambda: harness.batch_execution
    app.dependency_overrides[get_requested_ingestion_pipeline] = lambda: pipeline
    app.dependency_overrides[get_ingestion_pipeline] = lambda embedding, infrastructure: pipeline
    install_app_overrides(app, harness)
    app.dependency_overrides[get_tracing] = lambda: runtime
    return TestClient(app)


def observation_names(runtime: RecordingTracingRuntime) -> list[str]:
    return [observation.name for observation in runtime.observations]


def wait_for_job(client: TestClient, job_id: str) -> dict:
    for _ in range(200):
        job = client.get(f"/rag/batch/{job_id}").json()
        if job["status"] in {"completed", "failed"}:
            return job
        time.sleep(0.05)
    raise AssertionError(f"job {job_id} did not finish")


def test_single_execute_emits_full_trace_tree(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    runtime = RecordingTracingRuntime()
    client = make_client(tmp_path, runtime)
    with client:
        client.post(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/ingest")
        runtime.observations.clear()
        response = client.post(
            "/rag/execute",
            json={
                "query": SPANISH_QUERY,
                "strategy": "hybrid_bm25_rerank",
                "knowledge_base_ids": [DEMO_KNOWLEDGE_BASE_ID],
            },
        )
    assert response.status_code == 200, response.text

    (root,) = [o for o in runtime.observations if o.kind == "root"]
    assert root.name == "rag.hybrid_bm25_rerank"
    assert root.input == SPANISH_QUERY
    assert root.output == response.json()["answer"]
    assert root.tags == ("hybrid_bm25_rerank", "default", "single")
    assert root.session_id is None
    assert root.metadata["knowledge_base_ids"] == [DEMO_KNOWLEDGE_BASE_ID]
    assert root.metadata["latency_ms"] >= 0
    assert root.metadata["chunk_count"] == len(response.json()["chunks"])

    names = observation_names(runtime)
    for expected in [
        "retrieval.hybrid",
        "retrieval.vector",
        "retrieval.bm25",
        "vector_store.query",
        "reranking.llm_listwise",
        "answer.synthesize",
        "embedding.embed",
    ]:
        assert expected in names, names
    generations = [o for o in runtime.observations if o.kind == "generation"]
    assert [g.name for g in generations].count("language_model.complete") == 2
    assert all(g.usage is not None for g in generations)
    query_embeddings = [
        o for o in runtime.named("embedding.embed") if o.metadata["input_type"] == "query"
    ]
    assert query_embeddings

    vector_span = next(o for o in runtime.observations if o.name == "retrieval.vector")
    assert vector_span.metadata["knowledge_base_ids"] == [DEMO_KNOWLEDGE_BASE_ID]
    assert vector_span.metadata["chunks"][0]["text"]


def test_batch_groups_strategy_traces_in_one_session(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    runtime = RecordingTracingRuntime()
    client = make_client(tmp_path, runtime)
    with client:
        client.post(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/ingest")
        runtime.observations.clear()
        submission = client.post(
            "/rag/batch",
            json={
                "query": SPANISH_QUERY,
                "knowledge_base_ids": [DEMO_KNOWLEDGE_BASE_ID],
                "strategies": ["simple", "hybrid_bm25", "knowledge_graph"],
            },
        ).json()
        job = wait_for_job(client, submission["job_id"])

    assert job["status"] == "completed", job
    roots = [o for o in runtime.observations if o.kind == "root"]
    assert {root.name for root in roots} == {
        "embedding.warm_up",
        "rag.simple",
        "rag.hybrid_bm25",
        "rag.knowledge_graph",
    }
    assert {root.session_id for root in roots} == {submission["job_id"]}
    assert all("batch" in root.tags for root in roots)
    names = observation_names(runtime)
    assert {"retrieval.graph", "graph_store.neighborhood"} <= set(names)


def test_ingestion_emits_ingest_trace_with_report(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    runtime = RecordingTracingRuntime()
    harness = build_harness(tmp_path, tracing=runtime)
    report = harness.pipeline().ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))

    (root,) = [o for o in runtime.observations if o.kind == "root"]
    assert root.name == f"ingest.{DEMO_KNOWLEDGE_BASE_ID}"
    assert root.metadata["concepts"] == report.concepts
    assert root.metadata["chunks_upserted"] == report.chunks_upserted
    names = observation_names(runtime)
    for expected in [
        "knowledge.load",
        "chunking.chunk",
        "ingest.chunk_diff",
        "embedding.embed",
        "vector_store.upsert",
        "graph_store.upsert_concepts",
    ]:
        assert expected in names, names


def test_single_execute_scores_its_trace_in_the_background(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    runtime = RecordingTracingRuntime()
    client = make_client(tmp_path, runtime)
    with client:
        client.post(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/ingest")
        response = client.post(
            "/rag/execute",
            json={
                "query": SPANISH_QUERY,
                "strategy": "simple",
                "knowledge_base_ids": [DEMO_KNOWLEDGE_BASE_ID],
            },
        )
    assert response.status_code == 200, response.text

    trace_id = response.json()["trace_id"]
    (root,) = [o for o in runtime.observations if o.kind == "root" and o.name == "rag.simple"]
    scores_by_name = {score.name: score for score in runtime.scores}
    assert trace_id is not None
    assert {score.trace_id for score in runtime.scores} == {trace_id}
    assert {
        "evaluation.passed",
        "evaluation.gate.unsupported_figures",
        "evaluation.gate.hallucination_detector",
        "evaluation.gate.retrieval_answer_mismatch",
        "evaluation.unsupported_figure_count",
        "evaluation.question_context_similarity",
    } <= set(scores_by_name)
    assert root.output == response.json()["answer"]
