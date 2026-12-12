from datetime import UTC, datetime

import pytest

from ragson_sdk.chunks.schemas import Chunk, ConceptAttributes, ConceptFilter
from ragson_sdk.lexical.schemas import TextLanguage
from ragson_sdk.lexical_stores.errors import LexicalCollectionNotFoundError
from ragson_sdk.lexical_stores.schemas import (
    LexicalCollectionManifest,
    LexicalCopyRequest,
    LexicalDeletionRequest,
    LexicalSearchRequest,
    LexicalUpsertRequest,
)
from ragson_sdk.testing.lexical_stores import FakeLexicalStore

COLLECTION = "ragson_demo"


def _chunk(chunk_id: str, text: str, *, concept_type: str | None = None) -> Chunk:
    return Chunk(
        chunk_id=chunk_id,
        knowledge_base_id="demo",
        concept_path=f"concepts/{chunk_id}.md",
        ordinal=0,
        text=text,
        content_hash=chunk_id,
        concept=ConceptAttributes(concept_type=concept_type),
    )


def _store_with(*chunks: Chunk) -> FakeLexicalStore:
    store = FakeLexicalStore()
    store.upsert(
        LexicalUpsertRequest(collection=COLLECTION, language=TextLanguage.ENGLISH, chunks=chunks)
    )
    return store


def test_search_divides_scores_by_the_top_score_and_drops_non_matches():
    store = _store_with(
        _chunk("both", "solar panels and wind"),
        _chunk("one", "solar energy"),
        _chunk("none", "coal mining"),
    )

    results = store.search(LexicalSearchRequest(collection=COLLECTION, query="solar wind", top_k=5))

    assert [(chunk.chunk_id, chunk.score) for chunk in results] == [("both", 1.0), ("one", 0.5)]


def test_search_of_a_missing_collection_returns_nothing():
    results = FakeLexicalStore().search(
        LexicalSearchRequest(collection="missing", query="solar", top_k=5)
    )

    assert results == ()


def test_search_applies_the_concept_filter():
    store = _store_with(
        _chunk("guide", "solar guide", concept_type="guide"),
        _chunk("faq", "solar faq", concept_type="faq"),
    )

    results = store.search(
        LexicalSearchRequest(
            collection=COLLECTION,
            query="solar",
            top_k=5,
            concept_filter=ConceptFilter(concept_types=("faq",)),
        )
    )

    assert [chunk.chunk_id for chunk in results] == ["faq"]


def test_delete_chunks_and_describe_follow_the_writes():
    store = _store_with(_chunk("a", "solar"), _chunk("b", "wind"))

    store.delete_chunks(LexicalDeletionRequest(collection=COLLECTION, chunk_ids=("a",)))

    described = store.describe_collection(COLLECTION)
    assert described is not None
    assert described.chunk_count == 1
    assert store.describe_collection("missing") is None


def test_copy_collection_carries_chunks_language_and_manifest():
    store = _store_with(_chunk("a", "solar"))
    manifest = LexicalCollectionManifest(
        last_ingested_at=datetime(2026, 12, 8, tzinfo=UTC), language=TextLanguage.ENGLISH
    )
    store.upsert(
        LexicalUpsertRequest(
            collection=COLLECTION, language=TextLanguage.ENGLISH, manifest=manifest
        )
    )

    store.copy_collection(LexicalCopyRequest(source=COLLECTION, target="ragson_copy"))

    copied = store.describe_collection("ragson_copy")
    assert copied is not None
    assert copied.chunk_count == 1
    assert copied.manifest == manifest
    assert copied.language is TextLanguage.ENGLISH


def test_copy_of_a_missing_collection_raises():
    with pytest.raises(LexicalCollectionNotFoundError):
        FakeLexicalStore().copy_collection(LexicalCopyRequest(source="missing", target="copy"))
