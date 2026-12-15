import asyncio
from collections.abc import Sequence
from dataclasses import replace
from datetime import UTC, datetime
from typing import override

import pytest

from ragson_sdk.chunking.schemas import WholeDocumentChunking
from ragson_sdk.graph_stores.schemas import GraphConceptUpsertRequest
from ragson_sdk.knowledge.schemas import KnowledgeBaseSource
from ragson_sdk.lexical.schemas import TextLanguage
from ragson_sdk.lexical_stores.schemas import LexicalCollectionManifest, LexicalUpsertRequest
from ragson_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.vector_stores.naming import collection_name_for
from ragson_sdk.vector_stores.schemas import CollectionManifest, VectorUpsertRequest
from ragson_server.application.knowledge_base_drafts.schemas import UploadManifest
from ragson_server.application.knowledge_base_drafts.storage import (
    upload_paths,
    write_upload_manifest,
)
from ragson_server.application.knowledge_bases.bootstrap import bootstrap_knowledge_bases
from ragson_server.application.knowledge_bases.errors import KnowledgeBaseBootstrapStoppedError
from ragson_server.application.knowledge_bases.registry import KnowledgeBaseBootstrapTracker
from ragson_server.application.knowledge_bases.schemas import BootstrapSummary
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, build_harness, write_demo_bundle
from tests.test_ingestion_pipeline import CountingEmbeddingModel

DEMO_COLLECTION = collection_name_for(DEMO_KNOWLEDGE_BASE_ID, FAKE_EMBEDDINGS_MODEL_NAME)


def empty_collection_with_manifest(collection: str, embedding_model: str) -> VectorUpsertRequest:
    return VectorUpsertRequest(
        collection=collection,
        chunks=(),
        vectors=(),
        manifest=CollectionManifest(
            embedding_model=embedding_model,
            embedding_provider_type="openrouter",
            embedding_dimensions=8,
            chunking=WholeDocumentChunking(),
            last_ingested_at=datetime.now(UTC),
        ),
    )


def stored_hashes(vector_store: FakeVectorStore) -> dict[str, str]:
    return {chunk.chunk_id: chunk.content_hash for chunk in vector_store.chunks_in(DEMO_COLLECTION)}


def write_second_bundle(knowledge_bases_directory) -> None:
    second_bundle = knowledge_bases_directory / "second_kb"
    second_bundle.mkdir(parents=True, exist_ok=True)
    (second_bundle / "concepts").mkdir(exist_ok=True)
    (second_bundle / "concepts" / "embeddings.md").write_text(
        "---\ntype: concept\ntitle: Embeddings\n---\n\n# Embeddings\n\nVectores densos.",
        encoding="utf-8",
    )


def write_broken_bundle(knowledge_bases_directory) -> None:
    broken_bundle = knowledge_bases_directory / "broken_kb"
    broken_bundle.mkdir(parents=True, exist_ok=True)
    (broken_bundle / "concepts").mkdir(exist_ok=True)
    (broken_bundle / "concepts" / "broken.md").write_text(
        "---\ntype: concept\nsources: [not-a-dict]\n---\n\n# Roto\n\nFrontmatter inválido.",
        encoding="utf-8",
    )


async def test_bootstrap_ingests_all_knowledge_bases(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    write_second_bundle(tmp_path)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()

    summary = await bootstrap_knowledge_bases(
        harness.settings,
        pipeline,
        harness.vector_store,
        harness.graph_store,
        harness.lexical_store,
        tables=harness.knowledge_base_tables,
        default_indexes=harness.default_indexes,
        vector_store_targets=[harness.vector_store_target],
    )

    assert summary.ingested == (DEMO_KNOWLEDGE_BASE_ID, "second_kb")
    assert summary.failed == ()
    for knowledge_base_id in summary.ingested:
        collection = collection_name_for(knowledge_base_id, FAKE_EMBEDDINGS_MODEL_NAME)
        assert harness.vector_store.chunks_in(collection)
    assert await harness.graph_store.list_knowledge_base_ids() == summary.ingested


async def test_bootstrap_rebuilds_on_embedding_model_mismatch(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()
    await bootstrap_knowledge_bases(
        harness.settings,
        pipeline,
        harness.vector_store,
        harness.graph_store,
        harness.lexical_store,
        tables=harness.knowledge_base_tables,
        default_indexes=harness.default_indexes,
        vector_store_targets=[harness.vector_store_target],
    )
    chunk_count_before = len(harness.vector_store.chunks_in(DEMO_COLLECTION))
    stored = harness.vector_store.collections[DEMO_COLLECTION]
    assert stored.manifest is not None
    stored.manifest = stored.manifest.model_copy(update={"embedding_model": "tampered-model"})

    summary = await bootstrap_knowledge_bases(
        harness.settings,
        pipeline,
        harness.vector_store,
        harness.graph_store,
        harness.lexical_store,
        tables=harness.knowledge_base_tables,
        default_indexes=harness.default_indexes,
        vector_store_targets=[harness.vector_store_target],
    )

    assert summary.rebuilt == (DEMO_KNOWLEDGE_BASE_ID,)
    assert summary.failed == ()
    described = await harness.vector_store.describe_collection(DEMO_COLLECTION)
    assert described is not None
    assert described.manifest is not None
    assert described.manifest.embedding_model == FAKE_EMBEDDINGS_MODEL_NAME
    assert described.chunk_count == chunk_count_before


async def test_bootstrap_continues_when_one_knowledge_base_fails(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    write_broken_bundle(tmp_path)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()

    summary = await bootstrap_knowledge_bases(
        harness.settings,
        pipeline,
        harness.vector_store,
        harness.graph_store,
        harness.lexical_store,
        tables=harness.knowledge_base_tables,
        default_indexes=harness.default_indexes,
        vector_store_targets=[harness.vector_store_target],
    )

    assert summary.ingested == (DEMO_KNOWLEDGE_BASE_ID,)
    assert summary.failed == ("broken_kb",)


async def test_bootstrap_prunes_ghost_collections_and_preserves_other_models(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    pipeline = harness.pipeline()
    await harness.vector_store.upsert(
        empty_collection_with_manifest("knowledge_base_ghost", "old-model")
    )
    other_model_collection = collection_name_for(
        DEMO_KNOWLEDGE_BASE_ID, "other-embedding-model", "whole-doc"
    )
    await harness.vector_store.upsert(
        empty_collection_with_manifest(other_model_collection, "other-embedding-model")
    )
    ghost_concepts = harness.knowledge_base_loader.load(
        KnowledgeBaseSource(
            knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID, root=tmp_path / DEMO_KNOWLEDGE_BASE_ID
        )
    ).concepts[:1]
    await harness.graph_store.upsert_concepts(
        GraphConceptUpsertRequest(knowledge_base_id="ghost_kb", concepts=ghost_concepts)
    )
    await harness.lexical_store.upsert(
        LexicalUpsertRequest(
            collection="knowledge_base_ghost",
            language=TextLanguage.ENGLISH,
            manifest=LexicalCollectionManifest(
                last_ingested_at=datetime.now(UTC), language=TextLanguage.ENGLISH
            ),
        )
    )

    summary = await bootstrap_knowledge_bases(
        harness.settings,
        pipeline,
        harness.vector_store,
        harness.graph_store,
        harness.lexical_store,
        tables=harness.knowledge_base_tables,
        default_indexes=harness.default_indexes,
        vector_store_targets=[harness.vector_store_target],
    )

    assert summary.pruned_collections == ("knowledge_base_ghost",)
    assert summary.pruned_lexical_collections == ("knowledge_base_ghost",)
    assert summary.pruned_graph_knowledge_bases == ("ghost_kb",)
    assert "knowledge_base_ghost" not in await harness.vector_store.list_collections()
    assert other_model_collection in await harness.vector_store.list_collections()
    assert await harness.graph_store.list_knowledge_base_ids() == (DEMO_KNOWLEDGE_BASE_ID,)
    assert harness.vector_store.chunks_in(DEMO_COLLECTION)


class UnlistableVectorStore(FakeVectorStore):
    @override
    async def _list_collections(self) -> Sequence[str]:
        raise ConnectionError("chroma unavailable")


async def test_bootstrap_survives_store_listing_failure(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)

    harness = build_harness(tmp_path, vector_store=UnlistableVectorStore())
    pipeline = harness.pipeline()

    summary = await bootstrap_knowledge_bases(
        harness.settings,
        pipeline,
        harness.vector_store,
        harness.graph_store,
        harness.lexical_store,
        tables=harness.knowledge_base_tables,
        default_indexes=harness.default_indexes,
        vector_store_targets=[harness.vector_store_target],
    )

    assert summary.ingested == (DEMO_KNOWLEDGE_BASE_ID,)
    assert summary.pruned_collections == ()
    assert harness.vector_store.chunks_in(DEMO_COLLECTION)


async def test_bootstrap_syncs_new_and_modified_documents_incrementally(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    counting_embedding_model = CountingEmbeddingModel()
    pipeline = harness.pipeline(counting_embedding_model)
    await bootstrap_knowledge_bases(
        harness.settings,
        pipeline,
        harness.vector_store,
        harness.graph_store,
        harness.lexical_store,
        tables=harness.knowledge_base_tables,
        default_indexes=harness.default_indexes,
        vector_store_targets=[harness.vector_store_target],
    )
    calls_before = counting_embedding_model.document_batches
    hashes_before = stored_hashes(harness.vector_store)

    (tmp_path / DEMO_KNOWLEDGE_BASE_ID / "concepts" / "new.md").write_text(
        "---\ntype: concept\ntitle: Nuevo\n---\n\n# Nuevo\n\nConcepto recién creado.",
        encoding="utf-8",
    )
    (tmp_path / DEMO_KNOWLEDGE_BASE_ID / "concepts" / "hybrid.md").write_text(
        "---\n"
        "type: concept\n"
        "title: Búsqueda híbrida\n"
        "---\n"
        "\n# Búsqueda híbrida\n\nTexto modificado: ahora pondera distinto.\n",
        encoding="utf-8",
    )
    await bootstrap_knowledge_bases(
        harness.settings,
        pipeline,
        harness.vector_store,
        harness.graph_store,
        harness.lexical_store,
        tables=harness.knowledge_base_tables,
        default_indexes=harness.default_indexes,
        vector_store_targets=[harness.vector_store_target],
    )

    hashes_after = stored_hashes(harness.vector_store)
    hybrid_ids = {
        chunk_id for chunk_id in hashes_after if chunk_id.startswith("concepts/hybrid.md")
    }
    assert hybrid_ids
    assert all(hashes_after[chunk_id] != hashes_before[chunk_id] for chunk_id in hybrid_ids)
    untouched_ids = set(hashes_before) - hybrid_ids
    assert untouched_ids
    assert all(hashes_after[chunk_id] == hashes_before[chunk_id] for chunk_id in untouched_ids)
    stored_paths = {chunk.concept_path for chunk in harness.vector_store.chunks_in(DEMO_COLLECTION)}
    assert "concepts/new.md" in stored_paths
    assert "concepts/new.md" in harness.graph_store.nodes[DEMO_KNOWLEDGE_BASE_ID]
    # Only the new and the modified documents were re-embedded (batched in one call).
    assert counting_embedding_model.document_batches == calls_before + 1


async def test_bootstrap_prunes_deleted_document(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    counting_embedding_model = CountingEmbeddingModel()
    pipeline = harness.pipeline(counting_embedding_model)
    await bootstrap_knowledge_bases(
        harness.settings,
        pipeline,
        harness.vector_store,
        harness.graph_store,
        harness.lexical_store,
        tables=harness.knowledge_base_tables,
        default_indexes=harness.default_indexes,
        vector_store_targets=[harness.vector_store_target],
    )
    calls_before = counting_embedding_model.document_batches

    (tmp_path / DEMO_KNOWLEDGE_BASE_ID / "concepts" / "hybrid.md").unlink()
    await bootstrap_knowledge_bases(
        harness.settings,
        pipeline,
        harness.vector_store,
        harness.graph_store,
        harness.lexical_store,
        tables=harness.knowledge_base_tables,
        default_indexes=harness.default_indexes,
        vector_store_targets=[harness.vector_store_target],
    )

    stored_paths = {chunk.concept_path for chunk in harness.vector_store.chunks_in(DEMO_COLLECTION)}
    assert "concepts/hybrid.md" not in stored_paths
    assert "concepts/hybrid.md" not in harness.graph_store.nodes[DEMO_KNOWLEDGE_BASE_ID]
    assert stored_paths == {
        "concepts/bm25.md",
        "concepts/reranking.md",
        "concepts/orphan.md",
    }
    assert counting_embedding_model.document_batches == calls_before


async def test_a_stop_request_ends_the_bootstrap_instead_of_failing_a_knowledge_base(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    stop_requested = asyncio.Event()
    stop_requested.set()

    with pytest.raises(KnowledgeBaseBootstrapStoppedError):
        await bootstrap_knowledge_bases(
            harness.settings,
            harness.pipeline(),
            harness.vector_store,
            harness.graph_store,
            harness.lexical_store,
            tables=harness.knowledge_base_tables,
            default_indexes=harness.default_indexes,
            vector_store_targets=[harness.vector_store_target],
            stop_requested=stop_requested,
        )


def test_bootstrap_tracker_reports_failed_when_any_knowledge_base_failed():
    tracker = KnowledgeBaseBootstrapTracker()
    initial_state = tracker.state
    tracker.start()
    syncing_state = tracker.state

    tracker.finish(BootstrapSummary(ingested=("demo",), failed=("broken",)))

    assert (initial_state, syncing_state, tracker.state) == ("skipped", "syncing", "failed")


def test_bootstrap_tracker_reports_ready_when_every_knowledge_base_synced():
    tracker = KnowledgeBaseBootstrapTracker()
    tracker.start()

    tracker.finish(BootstrapSummary(ingested=("demo",)))

    assert tracker.state == "ready"


async def test_bootstrap_skips_a_knowledge_base_whose_default_index_it_cannot_read(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    stopped_store = FakeVectorStore()

    async def refuse_to_list() -> Sequence[str]:
        raise ConnectionError("the store is stopped")

    stopped_store._list_collections = refuse_to_list
    stopped_target = replace(
        harness.vector_store_target, connection_id="stopped", is_active=False, store=stopped_store
    )

    summary = await bootstrap_knowledge_bases(
        harness.settings,
        harness.pipeline(),
        harness.vector_store,
        harness.graph_store,
        harness.lexical_store,
        tables=harness.knowledge_base_tables,
        default_indexes=harness.default_indexes,
        vector_store_targets=[harness.vector_store_target, stopped_target],
    )

    assert summary.ingested == ()
    assert harness.vector_store.chunks_in(DEMO_COLLECTION) == ()


async def test_bootstrap_waits_for_a_stopped_store_before_it_builds_a_default_index(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)

    summary = await bootstrap_knowledge_bases(
        harness.settings,
        harness.pipeline(),
        harness.vector_store,
        harness.graph_store,
        harness.lexical_store,
        tables=harness.knowledge_base_tables,
        default_indexes=harness.default_indexes,
        vector_store_targets=[harness.vector_store_target],
        unreachable_vector_store_connection_ids=frozenset({"env:chroma"}),
    )

    assert summary.ingested == ()
    assert harness.vector_store.chunks_in(DEMO_COLLECTION) == ()


def write_benchmark_manifest(harness_settings, knowledge_base_id: str) -> None:
    recorded_at = datetime(2026, 12, 14, tzinfo=UTC)
    write_upload_manifest(
        upload_paths(knowledge_base_id, harness_settings),
        UploadManifest(
            knowledge_base_id=knowledge_base_id,
            title="Benchmark",
            source="benchmark",
            composer=None,
            created_at=recorded_at,
            updated_at=recorded_at,
            documents=(),
            log=(),
        ),
    )


async def test_bootstrap_never_embeds_a_benchmark_knowledge_base(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    write_second_bundle(tmp_path)
    harness = build_harness(tmp_path)
    write_benchmark_manifest(harness.settings, "second_kb")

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

    assert summary.ingested == (DEMO_KNOWLEDGE_BASE_ID,)
    second_collection = collection_name_for("second_kb", FAKE_EMBEDDINGS_MODEL_NAME)
    assert not harness.vector_store.chunks_in(second_collection)
