from rag_sdk.retrieval.retrievers.graph import GraphRetriever
from rag_sdk.retrieval.retrievers.vector import VectorRetriever
from rag_sdk.retrieval.schemas import (
    DEFAULT_GRAPH_SEED_CHUNK_COUNT,
    GraphExpansionDetails,
    RetrievalRequest,
)
from rag_sdk.vector_stores.naming import CollectionNamer
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, TestHarness, build_ingested_harness

SPANISH_QUERY = "¿Qué es la búsqueda híbrida en RAG?"


def build_retrievers(harness: TestHarness) -> tuple[VectorRetriever, GraphRetriever]:
    vector_retriever = VectorRetriever(
        embedding_model=harness.embedding_model, vector_store=harness.vector_store
    )
    graph_retriever = GraphRetriever(
        seed_retriever=vector_retriever,
        vector_store=harness.vector_store,
        graph_store=harness.graph_store,
        collection_namer=CollectionNamer(embedding_model_name=harness.embedding_model.model_name),
    )
    return vector_retriever, graph_retriever


def test_graph_expansion_preserves_seed_scores_and_reaches_neighbor_concepts(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    vector_retriever, graph_retriever = build_retrievers(harness)

    seeds = vector_retriever.retrieve(
        RetrievalRequest(
            query=SPANISH_QUERY,
            knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,),
            top_k=DEFAULT_GRAPH_SEED_CHUNK_COUNT,
        )
    )
    retrieval = graph_retriever.retrieve(
        RetrievalRequest(
            query=SPANISH_QUERY, knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,), top_k=10
        )
    )

    assert seeds.chunks
    scores_by_chunk_id = {chunk.chunk_id: chunk.score for chunk in retrieval.chunks}
    for seed in seeds.chunks:
        assert scores_by_chunk_id[seed.chunk_id] == seed.score
    concept_paths = {chunk.concept_path for chunk in retrieval.chunks}
    assert "concepts/hybrid.md" in concept_paths
    assert any(path != "concepts/hybrid.md" for path in concept_paths)
    assert isinstance(retrieval.details, GraphExpansionDetails)
    assert retrieval.details.expanded_nodes > 0
    assert all(0.0 <= chunk.score <= 1.0 for chunk in retrieval.chunks)


def test_graph_retrieval_returns_empty_without_ingested_content(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    _, graph_retriever = build_retrievers(harness)

    retrieval = graph_retriever.retrieve(
        RetrievalRequest(query=SPANISH_QUERY, knowledge_base_ids=("not_ingested_kb",), top_k=5)
    )

    assert retrieval.chunks == ()
    assert isinstance(retrieval.details, GraphExpansionDetails)
    assert retrieval.details.seed_paths == ()
