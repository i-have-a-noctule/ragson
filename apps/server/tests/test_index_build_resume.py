import threading
from datetime import UTC, datetime
from unittest.mock import MagicMock

from ragson_sdk.chunking.schemas import FixedSizeChunking
from ragson_sdk.testing.embedding_batches import FakeEmbeddingBatchClient
from ragson_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME
from ragson_sdk.vector_stores.naming import collection_name_for
from ragson_server.application.indexes.checkpoints import AppDatabaseEmbeddingBatchCheckpoints
from ragson_server.application.indexes.registry import IndexBuildRegistry
from ragson_server.application.indexes.resume import IndexBuildResumption, resume_index_builds
from ragson_server.application.indexes.schemas import (
    IndexBuildBatching,
    IndexBuildRequest,
    IndexStatus,
)
from ragson_server.application.indexes.service import index_id_for, start_index_build
from ragson_server.application.providers.schemas import ResolvedRoleKey
from ragson_server.infrastructure.app_database.schemas import PendingIndexBuild
from ragson_server.infrastructure.app_database.sql.app_database import SqlAppDatabase
from ragson_server.infrastructure.connections.errors import (
    SecretsStorageUnavailableError,
    UnknownConnectionError,
)
from ragson_server.infrastructure.connections.schemas import ConnectionDomain
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, build_harness, write_demo_bundle

CHUNKING = FixedSizeChunking(chunk_size=400, chunk_overlap=0)
INDEX_ID = index_id_for(CHUNKING)
CONNECTION_ID = "env:openai"
EMBEDDING_KEY = ResolvedRoleKey(
    connection_id=CONNECTION_ID, revision="1", model=FAKE_EMBEDDINGS_MODEL_NAME
)
COLLECTION = collection_name_for(DEMO_KNOWLEDGE_BASE_ID, FAKE_EMBEDDINGS_MODEL_NAME, INDEX_ID)
PENDING_BUILD = PendingIndexBuild(
    knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
    index_id=INDEX_ID,
    embedding_model=FAKE_EMBEDDINGS_MODEL_NAME,
    embedding_connection_id=CONNECTION_ID,
    chunking=CHUNKING,
    started_at=datetime(2026, 12, 8, tzinfo=UTC),
)


class ResumeSetup:
    def __init__(self, tmp_path, **settings_overrides: object) -> None:
        write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
        self.harness = build_harness(tmp_path, **settings_overrides)
        self.store = SqlAppDatabase.for_sqlite(database_path=tmp_path / "rag.sqlite3").index_builds
        self.client = FakeEmbeddingBatchClient(states=("in_progress", "completed"))
        self.resolver = MagicMock()
        self.resolver.resolve_embedding.return_value = EMBEDDING_KEY
        self.registry = IndexBuildRegistry()
        self.stop_requested = threading.Event()

    def resume_store(self):
        return self.store

    def pipeline(self, _embedding_key: ResolvedRoleKey):
        return self.harness.pipeline(
            embedding_batch_client=self.client,
            checkpoints=AppDatabaseEmbeddingBatchCheckpoints(resume_store=self.resume_store),
        )

    def batching(self, embedding_key: ResolvedRoleKey) -> IndexBuildBatching:
        return IndexBuildBatching(
            resume_store=self.resume_store,
            embedding_connection_id=embedding_key.connection_id,
            stop_requested=self.stop_requested,
        )

    def resumption(self) -> IndexBuildResumption:
        return IndexBuildResumption(
            settings=self.harness.settings,
            resume_store=self.resume_store,
            resolver=self.resolver,
            pipeline_for=self.pipeline,
            registry=self.registry,
            tables=self.harness.knowledge_base_tables,
            batching_for=self.batching,
            active_vector_store=lambda: self.harness.vector_store_target,
        )


async def settle(registry: IndexBuildRegistry) -> None:
    await registry.wait_for_running(timeout_seconds=10)


async def test_a_batch_build_keeps_its_row_until_it_settles(tmp_path):
    setup = ResumeSetup(tmp_path)

    build = start_index_build(
        DEMO_KNOWLEDGE_BASE_ID,
        IndexBuildRequest(chunking=CHUNKING),
        setup.pipeline(EMBEDDING_KEY),
        setup.registry,
        setup.harness.knowledge_base_tables,
        setup.batching(EMBEDDING_KEY),
        target=setup.harness.vector_store_target,
    )

    assert setup.store.list_pending() == (
        PENDING_BUILD.model_copy(update={"started_at": build.started_at}),
    )
    await settle(setup.registry)
    assert build.status is IndexStatus.READY
    assert setup.store.list_pending() == ()
    assert setup.store.load_checkpoint(COLLECTION) is None


async def test_a_shutdown_during_the_wait_keeps_the_row_and_the_checkpoint(tmp_path):
    setup = ResumeSetup(tmp_path)
    setup.stop_requested.set()

    build = start_index_build(
        DEMO_KNOWLEDGE_BASE_ID,
        IndexBuildRequest(chunking=CHUNKING),
        setup.pipeline(EMBEDDING_KEY),
        setup.registry,
        setup.harness.knowledge_base_tables,
        setup.batching(EMBEDDING_KEY),
        target=setup.harness.vector_store_target,
    )
    await settle(setup.registry)

    assert build.status is IndexStatus.FAILED
    assert len(setup.store.list_pending()) == 1
    assert setup.store.load_checkpoint(COLLECTION) is not None


async def test_a_restart_resumes_the_build_without_a_new_batch(tmp_path):
    setup = ResumeSetup(tmp_path)
    setup.stop_requested.set()
    start_index_build(
        DEMO_KNOWLEDGE_BASE_ID,
        IndexBuildRequest(chunking=CHUNKING),
        setup.pipeline(EMBEDDING_KEY),
        setup.registry,
        setup.harness.knowledge_base_tables,
        setup.batching(EMBEDDING_KEY),
        target=setup.harness.vector_store_target,
    )
    await settle(setup.registry)
    setup.stop_requested.clear()
    setup.registry = IndexBuildRegistry()

    await resume_index_builds(setup.resumption())
    await settle(setup.registry)

    resumed = setup.registry.get(DEMO_KNOWLEDGE_BASE_ID, FAKE_EMBEDDINGS_MODEL_NAME, INDEX_ID)
    assert resumed is not None
    assert resumed.status is IndexStatus.READY
    assert len(setup.client.submissions) == 1
    assert setup.store.list_pending() == ()


async def test_a_build_of_a_deleted_connection_is_forgotten(tmp_path):
    setup = ResumeSetup(tmp_path)
    setup.store.save_pending(PENDING_BUILD)
    setup.resolver.resolve_embedding.side_effect = UnknownConnectionError(
        connection_id=CONNECTION_ID, domain=ConnectionDomain.PROVIDER
    )

    await resume_index_builds(setup.resumption())

    assert setup.store.list_pending() == ()
    assert setup.registry.get(DEMO_KNOWLEDGE_BASE_ID, FAKE_EMBEDDINGS_MODEL_NAME, INDEX_ID) is None


async def test_a_build_of_a_deleted_knowledge_base_is_forgotten(tmp_path):
    setup = ResumeSetup(tmp_path)
    setup.store.save_pending(PENDING_BUILD.model_copy(update={"knowledge_base_id": "gone_kb"}))

    await resume_index_builds(setup.resumption())

    assert setup.store.list_pending() == ()


async def test_disabled_embedding_batches_forget_every_pending_build(tmp_path):
    setup = ResumeSetup(tmp_path, embedding_batches_enabled=False)
    setup.store.save_pending(PENDING_BUILD)

    await resume_index_builds(setup.resumption())

    assert setup.store.list_pending() == ()
    setup.resolver.resolve_embedding.assert_not_called()


async def test_a_transient_failure_postpones_the_resume_and_keeps_the_row(tmp_path):
    setup = ResumeSetup(tmp_path)
    setup.store.save_pending(PENDING_BUILD)
    setup.resolver.resolve_embedding.side_effect = SecretsStorageUnavailableError("keychain locked")

    await resume_index_builds(setup.resumption())

    assert setup.store.list_pending() == (PENDING_BUILD,)
