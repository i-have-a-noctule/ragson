import asyncio
from dataclasses import replace
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from structlog.testing import capture_logs

from ragson_sdk.chunking.schemas import RecursiveChunking
from ragson_sdk.core.schemas import DEFAULT_INDEX_ID
from ragson_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.vector_stores.naming import collection_name_for
from ragson_server.api.experiments.dependencies import get_execution_for_selections
from ragson_server.api.knowledge_bases.dependencies import (
    get_index_build_pipeline,
    get_index_build_target,
)
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.connections.schemas import ConnectionDraft
from ragson_server.application.indexes.errors import IndexBuildInProgressError
from ragson_server.application.indexes.registry import IndexBuildRegistry
from ragson_server.application.indexes.schemas import IndexBuild, IndexBuildRequest
from ragson_server.application.indexes.service import (
    has_any_default_index,
    index_id_for,
    start_index_build,
)
from ragson_server.application.indexes.stores import VectorStoreTarget, VectorStoreTargets
from ragson_server.application.infrastructure.factory import InfrastructureFactory
from ragson_server.application.infrastructure.resolution import InfrastructureResolver
from ragson_server.application.jobs.schemas import BatchExecution
from ragson_server.application.providers.role_schemas import ProviderSelections
from ragson_server.composition import get_vector_store_targets
from ragson_server.infrastructure.connections.schemas import ConnectionState, ConnectionStatus
from tests.conftest import (
    DEMO_KNOWLEDGE_BASE_ID,
    FAKE_CONNECTION_ID,
    SECOND_VECTOR_STORE_CONNECTION_ID,
    SECOND_VECTOR_STORE_NAME,
    TestHarness,
    build_harness,
    two_store_targets,
    write_demo_bundle,
)
from tests.test_api_e2e import (
    contender,
    demo_experiment_request,
    make_client,
    wait_for_experiment,
    wait_for_index_builds,
    write_demo_testset,
)

RECURSIVE_CHUNKING = {"chunker": "recursive", "chunk_size": 120, "chunk_overlap": 20}
INDEXES_PATH = f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes"


async def make_two_store_client(tmp_path) -> tuple[TestClient, TestHarness, TestHarness]:
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    write_demo_testset(tmp_path / "testsets")
    harness = build_harness(tmp_path, evaluation_testsets_directory=tmp_path / "testsets")
    second_harness = replace(
        harness,
        vector_store=FakeVectorStore(),
        vector_store_connection_id=SECOND_VECTOR_STORE_CONNECTION_ID,
        vector_store_name=SECOND_VECTOR_STORE_NAME,
    )
    pipelines = {
        FAKE_CONNECTION_ID: harness.pipeline(),
        SECOND_VECTOR_STORE_CONNECTION_ID: second_harness.pipeline(),
    }
    client, _ = make_client(tmp_path, harness)
    targets = two_store_targets(harness, second_harness.vector_store)
    overrides = client.app.dependency_overrides
    overrides[get_vector_store_targets] = lambda: targets

    def pipeline_of_target(target: VectorStoreTarget = Depends(get_index_build_target)):
        return pipelines[target.connection_id]

    overrides[get_index_build_pipeline] = pipeline_of_target
    executions = {
        None: await harness.batch_execution(),
        FAKE_CONNECTION_ID: await harness.batch_execution(),
        SECOND_VECTOR_STORE_CONNECTION_ID: await second_harness.batch_execution(),
    }

    async def execution_for_store(
        _selections: ProviderSelections, vector_store_connection_id: str | None
    ) -> BatchExecution:
        return executions[vector_store_connection_id]

    overrides[get_execution_for_selections] = lambda: execution_for_store
    return client, harness, second_harness


def build_index(client: TestClient, vector_store_connection_id: str | None) -> dict:
    response = client.post(
        INDEXES_PATH,
        json={
            "chunking": RECURSIVE_CHUNKING,
            "vector_store_connection_id": vector_store_connection_id,
        },
    )
    assert response.status_code == 202, response.text
    wait_for_index_builds(client, DEMO_KNOWLEDGE_BASE_ID)
    return response.json()


def build_the_default_index(client: TestClient) -> None:
    """The first index becomes the default, so a later build keeps its chunking id."""
    assert build_index(client, None)["index_id"] == DEFAULT_INDEX_ID


def stored_index_ids(store: FakeVectorStore) -> set[str]:
    return {
        collection.manifest.index_id
        for collection in store.collections.values()
        if collection.manifest is not None
    }


async def test_a_build_into_the_second_store_creates_its_collection_only_there(tmp_path):
    client, harness, second_harness = await make_two_store_client(tmp_path)
    with client:
        submission = build_index(client, SECOND_VECTOR_STORE_CONNECTION_ID)

    assert submission["vector_store_connection_id"] == SECOND_VECTOR_STORE_CONNECTION_ID
    assert stored_index_ids(second_harness.vector_store) == {submission["index_id"]}
    assert stored_index_ids(harness.vector_store) == set()
    collection = collection_name_for(
        DEMO_KNOWLEDGE_BASE_ID, FAKE_EMBEDDINGS_MODEL_NAME, submission["index_id"]
    )
    assert harness.lexical_store.chunks_in(second_harness.lexical_collection_for(collection))
    assert not harness.lexical_store.chunks_in(harness.lexical_collection_for(collection))


async def test_the_listing_reads_every_store_and_names_the_store_of_each_index(tmp_path):
    client, _, _ = await make_two_store_client(tmp_path)
    with client:
        build_the_default_index(client)
        index_id = build_index(client, None)["index_id"]
        build_index(client, SECOND_VECTOR_STORE_CONNECTION_ID)
        listing = client.get(INDEXES_PATH, params={"every_embedding_model": True}).json()

    assert [
        (index["index_id"], index["vector_store_connection_id"], index["in_default_vector_store"])
        for index in listing
        if index["index_id"] == index_id
    ] == [
        (index_id, FAKE_CONNECTION_ID, True),
        (index_id, SECOND_VECTOR_STORE_CONNECTION_ID, False),
    ]
    assert listing[-1]["vector_store_name"] == SECOND_VECTOR_STORE_NAME
    assert listing[-1]["vector_store_type"] == "qdrant"


async def test_a_delete_in_one_store_leaves_the_same_index_in_the_other_store_ready(tmp_path):
    client, harness, second_harness = await make_two_store_client(tmp_path)
    with client:
        build_the_default_index(client)
        index_id = build_index(client, None)["index_id"]
        build_index(client, SECOND_VECTOR_STORE_CONNECTION_ID)
        deleted = client.post(
            f"{INDEXES_PATH}/batch-delete",
            json={
                "indexes": [
                    {
                        "index_id": index_id,
                        "embedding_model": FAKE_EMBEDDINGS_MODEL_NAME,
                        "vector_store_connection_id": SECOND_VECTOR_STORE_CONNECTION_ID,
                    }
                ]
            },
        )
        listing = client.get(INDEXES_PATH).json()

    assert deleted.json()["deleted"] == [
        f"{FAKE_EMBEDDINGS_MODEL_NAME}#{index_id}@{SECOND_VECTOR_STORE_CONNECTION_ID}"
    ]
    assert stored_index_ids(second_harness.vector_store) == set()
    assert stored_index_ids(harness.vector_store) == {DEFAULT_INDEX_ID, index_id}
    assert [
        (index["vector_store_connection_id"], index["status"])
        for index in listing
        if index["index_id"] == index_id
    ] == [(FAKE_CONNECTION_ID, "ready")]


async def test_the_first_index_becomes_the_default_in_any_store(tmp_path):
    client, _, _ = await make_two_store_client(tmp_path)
    with client:
        first = build_index(client, SECOND_VECTOR_STORE_CONNECTION_ID)
        second = build_index(client, SECOND_VECTOR_STORE_CONNECTION_ID)
        replacing = client.post(
            INDEXES_PATH,
            json={
                "chunking": RECURSIVE_CHUNKING,
                "replace_default": True,
                "vector_store_connection_id": SECOND_VECTOR_STORE_CONNECTION_ID,
            },
        )
        unknown_store = client.post(
            INDEXES_PATH,
            json={"chunking": RECURSIVE_CHUNKING, "vector_store_connection_id": "env:nowhere"},
        )
        indexes = client.get(INDEXES_PATH, params={"every_embedding_model": True}).json()

    assert first["index_id"] == DEFAULT_INDEX_ID
    assert second["index_id"] != DEFAULT_INDEX_ID
    assert [
        (index["vector_store_connection_id"], index["index_id"])
        for index in indexes
        if index["is_default"]
    ] == [(SECOND_VECTOR_STORE_CONNECTION_ID, DEFAULT_INDEX_ID)]
    assert replacing.status_code == 409
    assert unknown_store.status_code == 422


async def test_a_default_build_in_progress_keeps_the_next_build_on_its_chunking_id(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    registry = IndexBuildRegistry()
    release = asyncio.Event()
    registry.track(
        IndexBuild(
            knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
            index_id=DEFAULT_INDEX_ID,
            embedding_model=FAKE_EMBEDDINGS_MODEL_NAME,
            vector_store_connection_id=FAKE_CONNECTION_ID,
            chunking=RecursiveChunking(chunk_size=200, chunk_overlap=20),
        ),
        release.wait(),
    )
    request = IndexBuildRequest(chunking=RecursiveChunking(chunk_size=120, chunk_overlap=20))

    build = start_index_build(
        DEMO_KNOWLEDGE_BASE_ID,
        request,
        harness.pipeline(),
        registry,
        harness.knowledge_base_tables,
        batching=None,
        target=harness.vector_store_target,
        leases=ClientLeases(),
        has_default_index=False,
    )
    release.set()
    await registry.wait_for_running(timeout_seconds=5)

    assert build.index_id == index_id_for(request.chunking, request.options)


async def test_an_index_building_in_one_store_refuses_a_build_in_another(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    registry = IndexBuildRegistry()
    chunking = RecursiveChunking(chunk_size=120, chunk_overlap=20)
    release = asyncio.Event()
    held_build = IndexBuild(
        knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
        index_id="recursive-120-20",
        embedding_model=FAKE_EMBEDDINGS_MODEL_NAME,
        vector_store_connection_id=FAKE_CONNECTION_ID,
        chunking=chunking,
    )
    registry.track(held_build, release.wait())
    second_target = await two_store_targets(harness, FakeVectorStore()).target(
        SECOND_VECTOR_STORE_CONNECTION_ID
    )

    with pytest.raises(IndexBuildInProgressError):
        start_index_build(
            DEMO_KNOWLEDGE_BASE_ID,
            IndexBuildRequest(chunking=chunking),
            harness.pipeline(),
            registry,
            harness.knowledge_base_tables,
            batching=None,
            target=second_target,
            leases=ClientLeases(),
            has_default_index=True,
        )
    release.set()
    await registry.wait_for_running(timeout_seconds=5)


async def test_an_index_is_not_built_while_its_delete_still_awaits(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    registry = IndexBuildRegistry()
    request = IndexBuildRequest(chunking=RecursiveChunking(chunk_size=120, chunk_overlap=20))

    with (
        registry.reserved(
            DEMO_KNOWLEDGE_BASE_ID,
            FAKE_EMBEDDINGS_MODEL_NAME,
            index_id_for(request.chunking, request.options),
        ),
        pytest.raises(IndexBuildInProgressError),
    ):
        start_index_build(
            DEMO_KNOWLEDGE_BASE_ID,
            request,
            harness.pipeline(),
            registry,
            harness.knowledge_base_tables,
            batching=None,
            target=harness.vector_store_target,
            leases=ClientLeases(),
            has_default_index=True,
        )


async def test_a_failing_vector_store_connection_is_left_out_of_the_listing(tmp_path):
    harness = build_harness(tmp_path)
    connections = harness.infrastructure_connections
    failing = await connections.create_connection(
        ConnectionDraft(
            connection_type="chroma", display_name="Broken Chroma", settings={"host": "nowhere"}
        )
    )
    await connections.save_status(
        failing.connection_id,
        ConnectionStatus(state=ConnectionState.FAILING, checked_at=datetime.now(UTC)),
    )
    targets = VectorStoreTargets(
        connections=connections,
        factory=InfrastructureFactory(connections=connections, tracing=harness.tracing),
        resolver=InfrastructureResolver(connections=connections),
        leases=ClientLeases(),
    )

    with capture_logs() as logs:
        every_target = await targets.every_target()

    assert every_target == []
    assert [log["event"] for log in logs] == ["vector_store_skipped_in_index_listing"]
    assert logs[0]["connection_id"] == failing.connection_id


class FakeStoreTargets(VectorStoreTargets):
    """Real target selection over one fake store, so a test controls whether it answers."""

    def __init__(self, harness: TestHarness, store: FakeVectorStore) -> None:
        connections = harness.infrastructure_connections
        super().__init__(
            connections=connections,
            factory=InfrastructureFactory(connections=connections, tracing=harness.tracing),
            resolver=InfrastructureResolver(connections=connections),
            leases=ClientLeases(),
        )
        self._store = store

    async def _target(self, connection, *, is_active):
        return VectorStoreTarget(
            connection_id=connection.connection_id,
            display_name=connection.display_name,
            infrastructure_type=connection.infrastructure_type,
            is_active=is_active,
            store=self._store,
        )


async def chroma_connection_with_status(harness: TestHarness, status: ConnectionStatus) -> str:
    connection = await harness.infrastructure_connections.create_connection(
        ConnectionDraft(
            connection_type="chroma", display_name="Stopped Chroma", settings={"host": "chroma"}
        )
    )
    await harness.infrastructure_connections.save_status(connection.connection_id, status)
    return connection.connection_id


async def saved_status(harness: TestHarness, connection_id: str) -> ConnectionStatus:
    views = await harness.infrastructure_connections.list_connections()
    return next(view.status for view in views if view.connection_id == connection_id)


STALE_CHECK = datetime.now(UTC) - timedelta(minutes=5)


async def test_a_stopped_store_with_an_old_ok_status_is_left_out_and_marked_failing(tmp_path):
    harness = build_harness(tmp_path)
    store = FakeVectorStore()
    store.reachable = False
    connection_id = await chroma_connection_with_status(
        harness, ConnectionStatus(state=ConnectionState.OK, checked_at=STALE_CHECK)
    )

    every_target = await FakeStoreTargets(harness, store).every_target()

    assert every_target == []
    saved = await saved_status(harness, connection_id)
    assert saved.state is ConnectionState.FAILING
    assert saved.checks[0].error == "unreachable"


async def test_a_failing_store_that_answers_again_comes_back_and_is_marked_ok(tmp_path):
    harness = build_harness(tmp_path)
    connection_id = await chroma_connection_with_status(
        harness, ConnectionStatus(state=ConnectionState.FAILING, checked_at=STALE_CHECK)
    )

    every_target = await FakeStoreTargets(harness, FakeVectorStore()).every_target()

    assert [target.connection_id for target in every_target] == [connection_id]
    saved = await saved_status(harness, connection_id)
    assert saved.state is ConnectionState.OK


async def test_a_recent_ok_status_is_trusted_without_a_ping(tmp_path):
    harness = build_harness(tmp_path)
    store = FakeVectorStore()
    store.reachable = False
    connection_id = await chroma_connection_with_status(
        harness, ConnectionStatus(state=ConnectionState.OK, checked_at=datetime.now(UTC))
    )

    every_target = await FakeStoreTargets(harness, store).every_target()

    assert [target.connection_id for target in every_target] == [connection_id]


def counted_queries(store: FakeVectorStore) -> list[str]:
    queried_collections: list[str] = []
    original_query = store._query

    async def counting_query(request):
        queried_collections.append(request.collection)
        return await original_query(request)

    store._query = counting_query
    return queried_collections


async def test_two_contenders_that_differ_only_by_store_query_their_own_store(tmp_path):
    client, harness, second_harness = await make_two_store_client(tmp_path)
    with client:
        build_the_default_index(client)
        index_id = build_index(client, None)["index_id"]
        build_index(client, SECOND_VECTOR_STORE_CONNECTION_ID)
        first_queries = counted_queries(harness.vector_store)
        second_queries = counted_queries(second_harness.vector_store)
        submission = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[
                    contender("simple", index_id=index_id),
                    {
                        **contender("simple", index_id=index_id),
                        "contender_id": "simple-qdrant",
                        "vector_store_connection_id": SECOND_VECTOR_STORE_CONNECTION_ID,
                    },
                ]
            ),
        )
        assert submission.status_code == 202, submission.text
        experiment = wait_for_experiment(client, submission.json()["experiment_id"])

    assert experiment["status"] == "completed", experiment
    assert [
        (stored["vector_store_connection_id"], stored["vector_store"]["display_name"])
        for stored in experiment["contenders"]
    ] == [
        (FAKE_CONNECTION_ID, "Fake vector store"),
        (SECOND_VECTOR_STORE_CONNECTION_ID, SECOND_VECTOR_STORE_NAME),
    ]
    assert first_queries
    assert second_queries


async def test_a_contender_whose_index_is_missing_in_its_store_names_the_store(tmp_path):
    client, _, _ = await make_two_store_client(tmp_path)
    with client:
        index_id = build_index(client, None)["index_id"]
        submission = client.post(
            "/experiments",
            json=demo_experiment_request(
                contenders=[
                    contender("simple", index_id=index_id),
                    {
                        **contender("simple", index_id=index_id),
                        "contender_id": "simple-qdrant",
                        "vector_store_connection_id": SECOND_VECTOR_STORE_CONNECTION_ID,
                    },
                ]
            ),
        )

    assert submission.status_code == 409
    assert SECOND_VECTOR_STORE_NAME in submission.json()["detail"]


async def test_a_store_that_does_not_answer_may_hold_the_default_so_none_is_made(tmp_path):
    harness = build_harness(tmp_path)
    store = FakeVectorStore()
    store.reachable = False
    await chroma_connection_with_status(
        harness, ConnectionStatus(state=ConnectionState.OK, checked_at=STALE_CHECK)
    )

    assert await has_any_default_index(DEMO_KNOWLEDGE_BASE_ID, FakeStoreTargets(harness, store))


async def test_a_knowledge_base_without_a_default_in_stores_that_answer_has_none(tmp_path):
    harness = build_harness(tmp_path)

    assert not await has_any_default_index(
        DEMO_KNOWLEDGE_BASE_ID, FakeStoreTargets(harness, FakeVectorStore())
    )
