from collections.abc import Iterable

import pytest

from rag_sdk.chunks.schemas import ConceptFilter, RetrievedChunk
from rag_sdk.integrations.rank_bm25.scorers import BM25OkapiScorer
from rag_sdk.lexical.schemas import BM25Config
from rag_sdk.retrieval.errors import ConceptFilterUnsupportedError
from rag_sdk.retrieval.lexical_index import LexicalIndexCache
from rag_sdk.retrieval.retrievers.bm25 import BM25Retriever
from rag_sdk.retrieval.retrievers.graph import GraphRetriever
from rag_sdk.retrieval.retrievers.vector import VectorRetriever
from rag_sdk.retrieval.schemas import RetrievalRequest
from rag_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME
from rag_sdk.vector_stores.naming import CollectionNamer, collection_name_for
from rag_sdk.vector_stores.schemas import LEGACY_RECORD_FORMAT_VERSION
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
    return CollectionNamer(embedding_model_name=harness.embedding_model.model_name)


def retrieved_paths(chunks: Iterable[RetrievedChunk]) -> set[str]:
    return {chunk.concept_path for chunk in chunks}


def test_vector_retrieval_keeps_only_filtered_concepts(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)

    result = vector_retriever(harness).retrieve(FILTERED_REQUEST)

    assert result.chunks
    assert retrieved_paths(result.chunks) == {DEMO_HYBRID_CONCEPT_PATH}


def test_bm25_retrieval_keeps_only_filtered_concepts(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    retriever = BM25Retriever(
        vector_store=harness.vector_store,
        collection_namer=collection_namer(harness),
        lexical_index_cache=LexicalIndexCache(),
        scorer=BM25OkapiScorer(config=BM25Config()),
    )

    unfiltered = retriever.retrieve(FILTERED_REQUEST.model_copy(update={"concept_filter": None}))
    filtered = retriever.retrieve(FILTERED_REQUEST)

    assert len(retrieved_paths(unfiltered.chunks)) > 1
    assert retrieved_paths(filtered.chunks) == {DEMO_HYBRID_CONCEPT_PATH}


def test_graph_neighbors_outside_the_filter_are_dropped(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    retriever = GraphRetriever(
        seed_retriever=vector_retriever(harness),
        vector_store=harness.vector_store,
        graph_store=harness.graph_store,
        collection_namer=collection_namer(harness),
    )

    result = retriever.retrieve(FILTERED_REQUEST)

    assert retrieved_paths(result.chunks) == {DEMO_HYBRID_CONCEPT_PATH}


def test_filtering_a_legacy_collection_asks_for_reingestion(tmp_path):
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
        retriever.retrieve(FILTERED_REQUEST)
    assert retriever.retrieve(FILTERED_REQUEST.model_copy(update={"concept_filter": None})).chunks
