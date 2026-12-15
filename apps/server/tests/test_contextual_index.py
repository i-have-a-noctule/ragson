from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from ragson_sdk.chunking.schemas import ChunkContextMode, ChunkingConfig, RecursiveChunking
from ragson_sdk.ingestion.fingerprint import source_fingerprint
from ragson_sdk.ingestion.index_options import IndexOptions
from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.testing.embeddings import deterministic_vector
from ragson_sdk.testing.language_models import FAKE_ANSWER
from ragson_sdk.vector_stores.schemas import ChunkFetchRequest
from ragson_server.application.indexes.chunk_contexts import AppDatabaseChunkContextCache
from ragson_server.application.infrastructure.app_data import copy_app_data
from ragson_server.application.providers.errors import MissingProviderRoleError
from ragson_server.application.providers.role_schemas import ProviderRole
from ragson_server.application.providers.schemas import ResolvedRoleKey
from ragson_server.infrastructure.app_database.sql.app_database import SqlAppDatabase
from ragson_server.infrastructure.app_database.sql.chunk_contexts import KEYS_PER_QUERY
from tests.conftest import (
    DEMO_KNOWLEDGE_BASE_ID,
    FakeProviderSelectionResolver,
    TestHarness,
    build_harness,
    connected_app_database,
    write_demo_bundle,
)
from tests.test_api_e2e import make_client, wait_for_index_builds

CONTEXTUAL = RecursiveChunking(
    chunk_size=100, chunk_overlap=0, chunk_context=ChunkContextMode.CONTEXTUAL
)


def harness_with_bundle(tmp_path) -> TestHarness:
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    return build_harness(tmp_path)


async def ingest(harness: TestHarness, chunking: ChunkingConfig | None, *, rebuild: bool = False):
    return await harness.pipeline().ingest(
        IngestionRequest(
            knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID, chunking=chunking, rebuild=rebuild
        )
    )


async def test_a_contextual_index_embeds_the_context_and_stores_the_text_apart(tmp_path):
    harness = harness_with_bundle(tmp_path)
    await ingest(harness, CONTEXTUAL)

    (collection,) = await harness.vector_store.list_collections()
    chunks = await harness.vector_store.fetch(ChunkFetchRequest(collection=collection))
    contextual = [chunk for chunk in chunks if chunk.context is not None]
    vectors = {
        stored.chunk.chunk_id: stored.vector for stored in await vectors_of(harness, collection)
    }
    manifest = await harness.vector_store.read_manifest(collection)

    assert contextual
    assert all(chunk.context == FAKE_ANSWER for chunk in contextual)
    assert all(FAKE_ANSWER not in chunk.text for chunk in chunks)
    assert vectors[contextual[0].chunk_id] == deterministic_vector(contextual[0].search_text)
    assert manifest is not None
    assert manifest.chunk_context_models == (harness.language_model.model_name,)


async def vectors_of(harness: TestHarness, collection: str):
    return await harness.vector_store._fetch_vectors(collection)


async def test_a_rebuild_and_a_sync_of_the_same_documents_make_no_call(tmp_path):
    harness = harness_with_bundle(tmp_path)
    await ingest(harness, CONTEXTUAL)
    calls_of_the_first_build = len(harness.language_model.calls)

    rebuilt = await ingest(harness, CONTEXTUAL, rebuild=True)
    synced = await ingest(harness, None)

    assert calls_of_the_first_build > 0
    assert len(harness.language_model.calls) == calls_of_the_first_build
    assert rebuilt.rebuilt
    assert synced.skipped_unchanged


def test_an_index_without_the_mode_keeps_its_fingerprint(tmp_path):
    harness = harness_with_bundle(tmp_path)
    bundle = harness.pipeline()._loaded_bundle(DEMO_KNOWLEDGE_BASE_ID, IndexOptions())
    plain = RecursiveChunking()
    digests = [
        source_fingerprint(
            bundle,
            chunking=chunking,
            options=IndexOptions(),
            embedding_model="fake",
            embedding_provider_type="fake",
            now=datetime.now(UTC),
        ).digest
        for chunking in (
            plain,
            RecursiveChunking.model_validate(plain.model_dump(exclude={"chunk_context"})),
            plain.model_copy(update={"chunk_context": ChunkContextMode.CONTEXTUAL}),
        )
    ]

    assert digests[0] == digests[1] != digests[2]


def test_the_preview_counts_the_calls_that_the_first_build_makes(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, harness = make_client(tmp_path)
    chunking = CONTEXTUAL.model_dump(mode="json")
    with client:
        client.post(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/ingest")
        preview = client.post(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/chunking-preview",
            json={"chunking": chunking},
        ).json()
        calls_before = len(harness.language_model.calls)
        submitted = client.post(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes", json={"chunking": chunking}
        )
        indexes = wait_for_index_builds(client, DEMO_KNOWLEDGE_BASE_ID)

    assert submitted.status_code == 202, submitted.text
    assert submitted.json()["index_id"] == "recursive-100-0-contextual"
    assert {index["status"] for index in indexes} == {"ready"}
    calls_of_the_build = len(harness.language_model.calls) - calls_before
    assert preview["knowledge_base_summary"]["context_calls"] == calls_of_the_build > 0


def test_a_contextual_build_without_a_model_is_refused(tmp_path, monkeypatch):
    def no_model(_resolver: FakeProviderSelectionResolver) -> ResolvedRoleKey:
        raise MissingProviderRoleError(role=ProviderRole.LLM)

    monkeypatch.setattr(FakeProviderSelectionResolver, "resolve_chunk_context_llm", no_model)
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path)
    with client:
        refused = client.post(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes",
            json={"chunking": CONTEXTUAL.model_dump(mode="json")},
        )

    assert refused.status_code == 422, refused.text


async def test_the_app_database_keeps_the_contexts_and_a_copy_moves_them(tmp_path):
    source = connected_app_database(tmp_path / "source.sqlite3")
    target = connected_app_database(tmp_path / "target.sqlite3")

    @asynccontextmanager
    async def open_source() -> AsyncIterator[SqlAppDatabase]:
        yield source

    cache = AppDatabaseChunkContextCache(open_app_database=open_source)
    keys = [f"key-{number}" for number in range(KEYS_PER_QUERY + 1)]
    for key in keys:
        await cache.save(key, f"context of {key}")

    counts = await copy_app_data(source, target)

    assert await cache.load(keys[-1:]) == {keys[-1]: f"context of {keys[-1]}"}
    assert counts.chunk_contexts_copied == len(keys)
    assert (await target.chunk_contexts.load([*keys, "missing"])).keys() == set(keys)
