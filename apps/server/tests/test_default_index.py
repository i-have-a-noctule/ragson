import time
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path

from fastapi.testclient import TestClient

from ragson_sdk.chunking.schemas import RecursiveChunking
from ragson_sdk.ingestion.pipeline import IngestionPipeline
from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME, FakeEmbeddingModel
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.tracing.noop import NoopTracingRuntime
from ragson_sdk.vector_stores.naming import collection_name_for
from ragson_server.api.experiments.dependencies import get_execution_for_selections
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.indexes.defaults import chosen_default_index
from ragson_server.application.indexes.registry import IndexBuildRegistry
from ragson_server.application.indexes.schemas import DefaultIndexCandidate, DefaultIndexLocation
from ragson_server.application.indexes.service import (
    list_indexes_of_every_embedding_model,
    make_default_index,
)
from ragson_server.application.infrastructure.schemas import ResolvedInfrastructureKey
from ragson_server.application.jobs.schemas import BatchExecution
from ragson_server.application.knowledge_bases.bootstrap import bootstrap_knowledge_bases
from ragson_server.application.knowledge_bases.service import (
    DefaultIndexReading,
    knowledge_base_infos,
)
from ragson_server.application.providers.role_schemas import ProviderSelections
from ragson_server.application.providers.schemas import ResolvedProviders, ResolvedRoleKey
from ragson_server.composition import (
    get_graph_store,
    get_ingestion_pipeline,
    get_settings,
    get_tracing,
    get_vector_store,
)
from ragson_server.main import create_app
from tests.conftest import (
    DEMO_KNOWLEDGE_BASE_ID,
    FAKE_CONNECTION_ID,
    SECOND_VECTOR_STORE_CONNECTION_ID,
    TestHarness,
    build_harness,
    install_app_overrides,
    two_store_targets,
    write_demo_bundle,
)
from tests.test_api_e2e import contender, demo_experiment_request, write_demo_testset

MODEL_A = "model-a"
MODEL_C = "model-c"
RECURSIVE_CHUNKING = {"chunker": "recursive", "chunk_size": 120, "chunk_overlap": 20}
INDEXES_PATH = f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes"
POLL_INTERVAL_SECONDS = 0.05
NOW = datetime(2026, 12, 13, tzinfo=UTC)


ACTIVE_STORE = FAKE_CONNECTION_ID
OTHER_STORE = SECOND_VECTOR_STORE_CONNECTION_ID


def candidate(
    embedding_model: str,
    *,
    store: str = ACTIVE_STORE,
    is_ready: bool = True,
    hours_ago: int = 0,
) -> DefaultIndexCandidate:
    return DefaultIndexCandidate(
        vector_store_connection_id=store,
        embedding_model=embedding_model,
        embedding_provider_type="openai",
        is_ready=is_ready,
        last_ingested_at=NOW - timedelta(hours=hours_ago),
    )


def chosen_location(
    candidates: list[DefaultIndexCandidate],
    *,
    recorded: tuple[str, str] | None = None,
    current_embedding_model: str | None = None,
) -> tuple[str, str] | None:
    chosen = chosen_default_index(
        candidates,
        recorded=DefaultIndexLocation(
            vector_store_connection_id=recorded[0], embedding_model=recorded[1]
        )
        if recorded
        else None,
        active_vector_store_connection_id=ACTIVE_STORE,
        current_embedding_model=current_embedding_model,
    )
    return (chosen.vector_store_connection_id, chosen.embedding_model) if chosen else None


def test_the_recorded_index_wins_while_it_is_ready():
    candidates = [candidate(MODEL_A, store=OTHER_STORE, hours_ago=2), candidate(MODEL_C)]

    assert chosen_location(
        candidates, recorded=(OTHER_STORE, MODEL_A), current_embedding_model=MODEL_C
    ) == (OTHER_STORE, MODEL_A)


def test_without_a_ready_recorded_index_the_role_model_in_the_active_store_wins():
    candidates = [
        candidate(MODEL_A, is_ready=False),
        candidate(MODEL_C, store=OTHER_STORE),
        candidate(MODEL_C, hours_ago=3),
    ]

    assert chosen_location(
        candidates, recorded=(ACTIVE_STORE, MODEL_A), current_embedding_model=MODEL_C
    ) == (ACTIVE_STORE, MODEL_C)


def test_without_a_record_or_a_role_model_index_the_latest_ready_index_wins_in_any_store():
    assert chosen_location(
        [candidate(MODEL_A, store=OTHER_STORE)], current_embedding_model=MODEL_C
    ) == (OTHER_STORE, MODEL_A)
    assert chosen_location(
        [candidate(MODEL_A, hours_ago=5), candidate(MODEL_C, store=OTHER_STORE, hours_ago=1)],
        current_embedding_model=FAKE_EMBEDDINGS_MODEL_NAME,
    ) == (OTHER_STORE, MODEL_C)


def test_an_index_that_is_not_ready_is_never_the_default():
    assert (
        chosen_location([candidate(MODEL_A, is_ready=False)], recorded=(ACTIVE_STORE, MODEL_A))
        is None
    )
    assert chosen_location([]) is None


async def test_without_a_record_the_only_ready_default_index_is_the_default(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await harness.pipeline(FakeEmbeddingModel(MODEL_A)).ingest(
        IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID)
    )

    chosen = await harness.default_indexes.chosen(
        DEMO_KNOWLEDGE_BASE_ID,
        [harness.vector_store_target],
        current_embedding_model=FAKE_EMBEDDINGS_MODEL_NAME,
    )

    assert chosen is not None
    assert chosen.embedding_model == MODEL_A


async def test_a_default_index_in_another_store_is_read_listed_and_made_default(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    second_harness = replace(
        harness,
        vector_store=FakeVectorStore(),
        vector_store_connection_id=SECOND_VECTOR_STORE_CONNECTION_ID,
    )
    second_pipeline = second_harness.pipeline(FakeEmbeddingModel(MODEL_A))
    await second_pipeline.ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))
    await second_pipeline.ingest(
        IngestionRequest(
            knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
            index_id="recursive-120-20",
            chunking=RecursiveChunking(chunk_size=120, chunk_overlap=20),
        )
    )
    targets = await two_store_targets(harness, second_harness.vector_store).every_target()
    second_target = targets[1]
    reading = DefaultIndexReading(
        targets=targets,
        defaults=harness.default_indexes,
        requested_embedding_model=None,
        current_embedding_model=FAKE_EMBEDDINGS_MODEL_NAME,
    )

    (knowledge_base,) = await knowledge_base_infos(harness.settings, reading)
    listed = await list_indexes_of_every_embedding_model(
        DEMO_KNOWLEDGE_BASE_ID,
        targets,
        IndexBuildRegistry(),
        defaults=harness.default_indexes,
        current_embedding_model=FAKE_EMBEDDINGS_MODEL_NAME,
    )
    await make_default_index(
        DEMO_KNOWLEDGE_BASE_ID,
        "recursive-120-20",
        second_target,
        harness.lexical_store,
        MODEL_A,
        IndexBuildRegistry(),
        harness.entity_graphs(),
        defaults=harness.default_indexes,
        every_target=targets,
        current_embedding_model=FAKE_EMBEDDINGS_MODEL_NAME,
    )
    promoted = await harness.default_indexes.chosen(
        DEMO_KNOWLEDGE_BASE_ID, targets, current_embedding_model=FAKE_EMBEDDINGS_MODEL_NAME
    )

    assert knowledge_base.ingested is True
    assert knowledge_base.embedding_model == MODEL_A
    assert knowledge_base.chunks > 0
    assert [
        (index.vector_store_connection_id, index.index_id) for index in listed if index.is_default
    ] == [(OTHER_STORE, "default")]
    assert promoted is not None
    assert promoted.vector_store_connection_id == OTHER_STORE
    stored_default = await second_target.store.read_manifest(
        collection_name_for(DEMO_KNOWLEDGE_BASE_ID, MODEL_A)
    )
    assert stored_default is not None
    assert stored_default.chunking == RecursiveChunking(chunk_size=120, chunk_overlap=20)


async def test_the_bootstrap_does_not_re_embed_a_default_index_of_another_model(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await harness.pipeline(FakeEmbeddingModel(MODEL_A)).ingest(
        IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID)
    )

    summary = await bootstrap_knowledge_bases(
        harness.settings,
        harness.pipeline(),
        harness.vector_store,
        harness.graph_store,
        harness.lexical_store,
        tables=harness.knowledge_base_tables,
        default_indexes=harness.default_indexes,
        vector_store_targets=[harness.vector_store_target],
    )

    assert summary.ingested == ()
    assert summary.failed == ()
    role_model_collection = collection_name_for(DEMO_KNOWLEDGE_BASE_ID, FAKE_EMBEDDINGS_MODEL_NAME)
    assert await harness.vector_store.describe_collection(role_model_collection) is None


def make_client(
    tmp_path: Path, mocker
) -> tuple[TestClient, dict[str, TestHarness], list[ProviderSelections]]:
    """The role default embeds with the fake model; models A and C embed with their own fakes."""
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    write_demo_testset(tmp_path / "testsets")
    role_harness = build_harness(tmp_path, evaluation_testsets_directory=tmp_path / "testsets")
    harnesses = {FAKE_EMBEDDINGS_MODEL_NAME: role_harness} | {
        model: build_harness(
            tmp_path,
            embedding_model=FakeEmbeddingModel(model),
            vector_store=role_harness.vector_store,
            graph_store=role_harness.graph_store,
            language_model=role_harness.language_model,
            judge_language_model=role_harness.judge_language_model,
            evaluation_testsets_directory=tmp_path / "testsets",
        )
        for model in (MODEL_A, MODEL_C)
    }
    pipelines = {model: harness.pipeline() for model, harness in harnesses.items()}
    experiment_selections: list[ProviderSelections] = []

    async def pipeline_for(
        embedding_key: ResolvedRoleKey,
        _infrastructure_key: ResolvedInfrastructureKey,
        _leases: ClientLeases,
    ) -> IngestionPipeline:
        return pipelines[embedding_key.model]

    async def execution_for(
        selections: ProviderSelections, _vector_store_connection_id: str | None
    ) -> BatchExecution:
        experiment_selections.append(selections)
        embedding_model = selections.embedding.model if selections.embedding else None
        return await harnesses[embedding_model or FAKE_EMBEDDINGS_MODEL_NAME].batch_execution()

    def harness_for(resolved: ResolvedProviders) -> TestHarness:
        return harnesses[resolved.key.embedding.model]

    app = create_app()
    app.dependency_overrides[get_settings] = lambda: role_harness.settings
    app.dependency_overrides[get_vector_store] = lambda: role_harness.vector_store
    app.dependency_overrides[get_graph_store] = lambda: role_harness.graph_store
    app.dependency_overrides[get_ingestion_pipeline] = pipeline_for
    app.dependency_overrides[get_tracing] = NoopTracingRuntime
    app.dependency_overrides[get_execution_for_selections] = lambda: execution_for
    install_app_overrides(app, role_harness)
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
    return TestClient(app), harnesses, experiment_selections


def embedding_selection(model: str) -> dict[str, str]:
    return {"connection_id": FAKE_CONNECTION_ID, "model": model}


def every_index(client: TestClient) -> list[dict]:
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        indexes = client.get(INDEXES_PATH, params={"every_embedding_model": True}).json()
        if all(index["status"] != "building" for index in indexes):
            return indexes
        time.sleep(POLL_INTERVAL_SECONDS)
    raise TimeoutError("the index builds did not finish")


def demo_knowledge_base(client: TestClient) -> dict:
    return next(
        knowledge_base
        for knowledge_base in client.get("/knowledge-bases").json()
        if knowledge_base["id"] == DEMO_KNOWLEDGE_BASE_ID
    )


def defaults_of(indexes: list[dict]) -> list[tuple[str, str]]:
    return [
        (index["embedding_model"], index["index_id"]) for index in indexes if index["is_default"]
    ]


def test_the_default_index_keeps_its_model_when_the_role_model_changes(tmp_path, mocker):
    client, _, experiment_selections = make_client(tmp_path, mocker)
    with client:
        built = client.post(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/ingest",
            json={"embedding": embedding_selection(MODEL_A)},
        )
        assert built.status_code == 200, built.text

        knowledge_base = demo_knowledge_base(client)
        indexes = every_index(client)
        answer = client.post(
            "/rag/execute",
            json={
                "query": "What is hybrid search?",
                "strategy": "simple",
                "knowledge_base_ids": [DEMO_KNOWLEDGE_BASE_ID],
            },
        )
        submission = client.post(
            "/experiments", json=demo_experiment_request(contenders=[contender("simple")])
        )

    assert knowledge_base["ingested"] is True
    assert knowledge_base["embedding_model"] == MODEL_A
    assert knowledge_base["chunks"] == built.json()["chunks_upserted"] > 0
    assert defaults_of(indexes) == [(MODEL_A, "default")]
    assert answer.status_code == 200, answer.text
    assert answer.json()["chunks"]
    assert submission.status_code == 202, submission.text
    contender_embeddings = [
        selections.embedding.model for selections in experiment_selections if selections.embedding
    ]
    assert contender_embeddings == [MODEL_A]


def test_make_default_on_an_index_of_another_model_makes_it_the_only_default(tmp_path, mocker):
    client, _, _ = make_client(tmp_path, mocker)
    with client:
        assert client.post(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/ingest").status_code == 200
        build = client.post(
            INDEXES_PATH,
            json={"chunking": RECURSIVE_CHUNKING, "embedding": embedding_selection(MODEL_C)},
        )
        assert build.status_code == 202, build.text
        every_index(client)

        promoted = client.post(
            f"{INDEXES_PATH}/recursive-120-20/default", params={"embedding_model": MODEL_C}
        )
        after_promotion = every_index(client)
        knowledge_base = demo_knowledge_base(client)
        restored = client.post(
            f"{INDEXES_PATH}/default/default",
            params={"embedding_model": FAKE_EMBEDDINGS_MODEL_NAME},
        )
        after_restore = every_index(client)
        again = client.post(
            f"{INDEXES_PATH}/default/default",
            params={"embedding_model": FAKE_EMBEDDINGS_MODEL_NAME},
        )

    assert promoted.status_code == 204, promoted.text
    assert defaults_of(after_promotion) == [(MODEL_C, "default")]
    assert knowledge_base["embedding_model"] == MODEL_C
    assert restored.status_code == 204, restored.text
    assert defaults_of(after_restore) == [(FAKE_EMBEDDINGS_MODEL_NAME, "default")]
    assert {(index["embedding_model"], index["index_id"]) for index in after_restore} == {
        (FAKE_EMBEDDINGS_MODEL_NAME, "default"),
        (MODEL_C, "default"),
    }
    assert again.status_code == 409
