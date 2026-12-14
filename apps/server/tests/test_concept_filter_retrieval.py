from collections.abc import Iterable

import pytest

from ragson_sdk.chunks.schemas import ConceptFilter, RetrievedChunk
from ragson_sdk.lexical_stores.schemas import LexicalColumnWeights
from ragson_sdk.retrieval.errors import ConceptFilterUnsupportedError
from ragson_sdk.retrieval.retrievers.bm25 import BM25Retriever
from ragson_sdk.retrieval.retrievers.graph import GraphRetriever
from ragson_sdk.retrieval.retrievers.vector import VectorRetriever
from ragson_sdk.retrieval.schemas import RetrievalRequest
from ragson_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME
from ragson_sdk.vector_stores.naming import CollectionNamer, collection_name_for
from ragson_sdk.vector_stores.schemas import LEGACY_RECORD_FORMAT_VERSION
from tests.conftest import (
    DEMO_HYBRID_CONCEPT_PATH,
    DEMO_KNOWLEDGE_BASE_ID,
    TestHarness,
    build_ingested_harness,
)

# Each term occurs in one concept only, so BM25 scores both concepts above zero.
QUERY = "Okapi combina"
RETRIEVAL_TAG_FILTER = ConceptFilter(tags=("retrieval",))
FILTERED_REQUEST = RetrievalRequest(
    query=QUERY,
    knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,),
    top_k=10,
    concept_filter=RETRIEVAL_TAG_FILTER,
)


def vector_retriever(harness: TestHarness) -> VectorRetriever:
    return VectorRetriever(
        embedding_model=harness.embedding_model, vector_store=harness.vector_store
    )


def collection_namer(harness: TestHarness) -> CollectionNamer:
    return CollectionNamer(
        embedding_model_name=harness.embedding_model.model_name,
        vector_store_connection_id=harness.vector_store_connection_id,
    )


def retrieved_paths(chunks: Iterable[RetrievedChunk]) -> set[str]:
    return {chunk.concept_path for chunk in chunks}


async def test_vector_retrieval_keeps_only_filtered_concepts(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)

    result = await vector_retriever(harness).retrieve(FILTERED_REQUEST)

    assert result.chunks
    assert retrieved_paths(result.chunks) == {DEMO_HYBRID_CONCEPT_PATH}


async def test_bm25_retrieval_keeps_only_filtered_concepts(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    retriever = BM25Retriever(
        lexical_store=harness.lexical_store,
        collection_namer=collection_namer(harness),
        column_weights=LexicalColumnWeights(),
    )

    unfiltered = await retriever.retrieve(
        FILTERED_REQUEST.model_copy(update={"concept_filter": None})
    )
    filtered = await retriever.retrieve(FILTERED_REQUEST)

    assert len(retrieved_paths(unfiltered.chunks)) > 1
    assert retrieved_paths(filtered.chunks) == {DEMO_HYBRID_CONCEPT_PATH}


async def test_graph_neighbors_outside_the_filter_are_dropped(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    retriever = GraphRetriever(
        seed_retriever=vector_retriever(harness),
        vector_store=harness.vector_store,
        graph_store=harness.graph_store,
        collection_namer=collection_namer(harness),
    )

    result = await retriever.retrieve(FILTERED_REQUEST)

    assert retrieved_paths(result.chunks) == {DEMO_HYBRID_CONCEPT_PATH}


async def test_filtering_a_legacy_collection_asks_for_reingestion(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    stored = harness.vector_store.collections[
        collection_name_for(DEMO_KNOWLEDGE_BASE_ID, FAKE_EMBEDDINGS_MODEL_NAME)
    ]
    assert stored.manifest is not None
    stored.manifest = stored.manifest.model_copy(
        update={"record_format_version": LEGACY_RECORD_FORMAT_VERSION}
    )
    retriever = vector_retriever(harness)

    with pytest.raises(ConceptFilterUnsupportedError, match="re-ingest"):
        await retriever.retrieve(FILTERED_REQUEST)
    assert (
        await retriever.retrieve(FILTERED_REQUEST.model_copy(update={"concept_filter": None}))
    ).chunks
