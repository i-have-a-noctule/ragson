from pathlib import Path
from typing import override

import pytest

from ragson_sdk.chunks.building import retrieved
from ragson_sdk.chunks.schemas import Chunk, RetrievedChunk
from ragson_sdk.core.schemas import DEFAULT_INDEX_ID
from ragson_sdk.graph_stores.errors import KnowledgeGraphMissingError
from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.retrieval.base import Retriever
from ragson_sdk.retrieval.retrievers.graph import MAXIMUM_EXPANDED_CONCEPTS, GraphRetriever
from ragson_sdk.retrieval.retrievers.vector import VectorRetriever
from ragson_sdk.retrieval.schemas import (
    DEFAULT_GRAPH_SEED_CHUNK_COUNT,
    GraphExpansionDetails,
    GraphRetrievalConfig,
    Ranking,
    RetrievalRequest,
    RetrieverName,
)
from ragson_sdk.strategies.schemas import DEFAULT_TOP_K
from ragson_sdk.vector_stores.naming import CollectionNamer
from ragson_sdk.vector_stores.schemas import ChunkFetchRequest
from tests.conftest import (
    DEMO_KNOWLEDGE_BASE_ID,
    TestHarness,
    build_harness,
    build_ingested_harness,
)

SPANISH_QUERY = "¿Qué es la búsqueda híbrida en RAG?"


def build_retrievers(harness: TestHarness) -> tuple[VectorRetriever, GraphRetriever]:
    vector_retriever = VectorRetriever(
        embedding_model=harness.embedding_model, vector_store=harness.vector_store
    )
    graph_retriever = GraphRetriever(
        seed_retriever=vector_retriever,
        vector_store=harness.vector_store,
        graph_store=harness.graph_store,
        collection_namer=CollectionNamer(
            embedding_model_name=harness.embedding_model.model_name,
            vector_store_connection_id=harness.vector_store_connection_id,
        ),
    )
    return vector_retriever, graph_retriever


async def test_graph_expansion_preserves_seed_scores_and_reaches_neighbor_concepts(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    vector_retriever, graph_retriever = build_retrievers(harness)

    seeds = await vector_retriever.retrieve(
        RetrievalRequest(
            query=SPANISH_QUERY,
            knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,),
            top_k=DEFAULT_GRAPH_SEED_CHUNK_COUNT,
        )
    )
    retrieval = await graph_retriever.retrieve(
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
    assert retrieval.details.seed_latency_ms > 0
    assert retrieval.details.expansion_latency_ms > 0
    assert (
        retrieval.details.seed_latency_ms + retrieval.details.expansion_latency_ms
        <= retrieval.latency_ms
    )
    assert all(0.0 <= chunk.score <= 1.0 for chunk in retrieval.chunks)


class FixedSeedRetriever(Retriever):
    name = RetrieverName.VECTOR

    def __init__(self, seeds: tuple[RetrievedChunk, ...]) -> None:
        super().__init__()
        self._seeds = seeds

    @override
    async def _retrieve(self, request: RetrievalRequest) -> Ranking:
        return Ranking(candidates=self._seeds)


def write_two_section_concept(directory: Path, name: str, topic: str) -> None:
    section = f"{topic} details. " * 30
    (directory / f"{name}.md").write_text(
        f"---\ntype: concept\ntitle: {name}\n---\n\n# {name}\n\n## First\n\n{section}\n\n"
        f"## Second\n\n{section}\n",
        encoding="utf-8",
    )


async def test_unmatched_chunks_of_seed_concepts_rank_below_the_best_seed(tmp_path):
    bundle = tmp_path / DEMO_KNOWLEDGE_BASE_ID
    bundle.mkdir()
    # "alpha" sorts before "zeta", so a tie on score would put the weak concept first.
    write_two_section_concept(bundle, "zeta", "Vacation")
    write_two_section_concept(bundle, "alpha", "Relocation")
    harness = build_harness(tmp_path)
    await harness.pipeline().ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))
    namer = CollectionNamer(
        embedding_model_name=harness.embedding_model.model_name,
        vector_store_connection_id=harness.vector_store_connection_id,
    )
    stored = await harness.vector_store.fetch(
        ChunkFetchRequest(
            collection=namer.collection_for(DEMO_KNOWLEDGE_BASE_ID, DEFAULT_INDEX_ID),
            concept_paths=("zeta.md", "alpha.md"),
        )
    )
    chunks_by_id = {chunk.chunk_id: chunk for chunk in stored}
    best_seed = chunks_by_id["zeta.md::0"]
    weak_seed = chunks_by_id["alpha.md::0"]
    graph_retriever = GraphRetriever(
        seed_retriever=FixedSeedRetriever(
            (retrieved(best_seed, score=0.9), retrieved(weak_seed, score=0.5))
        ),
        vector_store=harness.vector_store,
        graph_store=harness.graph_store,
        collection_namer=namer,
    )

    retrieval = await graph_retriever.retrieve(
        RetrievalRequest(query="vacation", knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,), top_k=10)
    )

    assert len(stored) == 4
    assert retrieval.chunks[0].chunk_id == best_seed.chunk_id
    seed_ids = {best_seed.chunk_id, weak_seed.chunk_id}
    assert all(chunk.score < 0.9 for chunk in retrieval.chunks if chunk.chunk_id not in seed_ids)
    scores_by_id = {chunk.chunk_id: chunk.score for chunk in retrieval.chunks}
    assert scores_by_id["zeta.md::1"] > scores_by_id["alpha.md::1"]


def write_linked_concept(directory: Path, name: str, linked_name: str | None) -> None:
    link = f"See [{linked_name}]({linked_name}.md).\n" if linked_name else ""
    (directory / f"{name}.md").write_text(
        f"---\ntype: concept\ntitle: {name}\n---\n\n# {name}\n\n{name} details.\n\n{link}",
        encoding="utf-8",
    )


async def test_a_neighbor_scores_from_the_seed_that_reached_it(tmp_path):
    bundle = tmp_path / DEMO_KNOWLEDGE_BASE_ID
    bundle.mkdir()
    write_linked_concept(bundle, "strong", "strong-neighbor")
    write_linked_concept(bundle, "weak", "aweak-neighbor")
    write_linked_concept(bundle, "strong-neighbor", None)
    write_linked_concept(bundle, "aweak-neighbor", None)
    harness = build_harness(tmp_path)
    await harness.pipeline().ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))
    namer = CollectionNamer(
        embedding_model_name=harness.embedding_model.model_name,
        vector_store_connection_id=harness.vector_store_connection_id,
    )
    stored = await harness.vector_store.fetch(
        ChunkFetchRequest(
            collection=namer.collection_for(DEMO_KNOWLEDGE_BASE_ID, DEFAULT_INDEX_ID),
            concept_paths=("strong.md", "weak.md"),
        )
    )
    seeds_by_path = {chunk.concept_path: chunk for chunk in stored}
    graph_retriever = GraphRetriever(
        seed_retriever=FixedSeedRetriever(
            (
                retrieved(seeds_by_path["strong.md"], score=0.9),
                retrieved(seeds_by_path["weak.md"], score=0.5),
            )
        ),
        vector_store=harness.vector_store,
        graph_store=harness.graph_store,
        collection_namer=namer,
    )

    retrieval = await graph_retriever.retrieve(
        RetrievalRequest(query="strong", knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,), top_k=10)
    )

    decay = GraphRetrievalConfig().neighbor_score_decay
    scores_by_path = {chunk.concept_path: chunk.score for chunk in retrieval.chunks}
    assert scores_by_path["strong-neighbor.md"] == pytest.approx(0.9 * decay)
    assert scores_by_path["aweak-neighbor.md"] == pytest.approx(0.5 * decay)


async def test_graph_retrieval_returns_empty_without_ingested_content(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    _, graph_retriever = build_retrievers(harness)

    retrieval = await graph_retriever.retrieve(
        RetrievalRequest(query=SPANISH_QUERY, knowledge_base_ids=("not_ingested_kb",), top_k=5)
    )

    assert retrieval.chunks == ()
    assert isinstance(retrieval.details, GraphExpansionDetails)
    assert retrieval.details.seed_paths == ()


async def test_graph_retrieval_refuses_a_knowledge_base_with_no_graph(tmp_path):
    harness, _ = build_ingested_harness(tmp_path)
    await harness.graph_store.delete_knowledge_base(DEMO_KNOWLEDGE_BASE_ID)
    _, graph_retriever = build_retrievers(harness)

    with pytest.raises(KnowledgeGraphMissingError) as raised:
        await graph_retriever.retrieve(
            RetrievalRequest(
                query=SPANISH_QUERY, knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,), top_k=5
            )
        )

    assert raised.value.knowledge_base_id == DEMO_KNOWLEDGE_BASE_ID


async def ingest_hub_bundle(
    tmp_path: Path, leaf_count: int
) -> tuple[TestHarness, CollectionNamer, dict[str, Chunk]]:
    bundle = tmp_path / DEMO_KNOWLEDGE_BASE_ID
    bundle.mkdir()
    leaf_names = [f"leaf-{number:03d}" for number in range(leaf_count)]
    links = "\n".join(f"- [{name}]({name}.md)" for name in leaf_names)
    (bundle / "hub.md").write_text(
        f"---\ntype: concept\ntitle: hub\n---\n\n# hub\n\n{links}\n", encoding="utf-8"
    )
    for name in leaf_names:
        (bundle / f"{name}.md").write_text(
            f"---\ntype: concept\ntitle: {name}\n---\n\n# {name}\n\nAbout {name}.\n",
            encoding="utf-8",
        )
    harness = build_harness(tmp_path)
    await harness.pipeline().ingest(IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID))
    namer = CollectionNamer(
        embedding_model_name=harness.embedding_model.model_name,
        vector_store_connection_id=harness.vector_store_connection_id,
    )
    stored = await harness.vector_store.fetch(
        ChunkFetchRequest(collection=namer.collection_for(DEMO_KNOWLEDGE_BASE_ID, DEFAULT_INDEX_ID))
    )
    return harness, namer, {chunk.concept_path: chunk for chunk in stored}


async def test_the_expansion_reaches_the_answer_when_the_seeds_fill_it(tmp_path):
    harness, namer, chunks_by_path = await ingest_hub_bundle(tmp_path, leaf_count=8)
    seeds = tuple(
        retrieved(chunks_by_path[f"leaf-{number:03d}.md"], score=0.9 - number / 100)
        for number in range(8)
    )
    graph_retriever = GraphRetriever(
        seed_retriever=FixedSeedRetriever(seeds),
        vector_store=harness.vector_store,
        graph_store=harness.graph_store,
        collection_namer=namer,
        config=GraphRetrievalConfig(seed_chunk_count_per_knowledge_base=DEFAULT_TOP_K),
    )

    retrieval = await graph_retriever.retrieve(
        RetrievalRequest(
            query="hub", knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,), top_k=DEFAULT_TOP_K
        )
    )

    assert DEFAULT_GRAPH_SEED_CHUNK_COUNT < DEFAULT_TOP_K
    assert len(retrieval.chunks) == DEFAULT_TOP_K
    assert retrieval.chunks[-1].concept_path == "hub.md"


async def test_graph_expansion_keeps_only_the_nearest_concepts(tmp_path):
    leaf_count = MAXIMUM_EXPANDED_CONCEPTS + 20
    harness, namer, chunks_by_path = await ingest_hub_bundle(tmp_path, leaf_count=leaf_count)
    graph_retriever = GraphRetriever(
        seed_retriever=FixedSeedRetriever((retrieved(chunks_by_path["hub.md"], score=0.9),)),
        vector_store=harness.vector_store,
        graph_store=harness.graph_store,
        collection_namer=namer,
    )

    retrieval = await graph_retriever.retrieve(
        RetrievalRequest(query="hub", knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,), top_k=500)
    )

    concept_paths = {chunk.concept_path for chunk in retrieval.candidates}
    assert isinstance(retrieval.details, GraphExpansionDetails)
    assert retrieval.details.expanded_nodes == MAXIMUM_EXPANDED_CONCEPTS
    assert retrieval.details.links == MAXIMUM_EXPANDED_CONCEPTS - 1
    assert len(concept_paths) == MAXIMUM_EXPANDED_CONCEPTS
    assert "leaf-000.md" in concept_paths
    assert f"leaf-{leaf_count - 1:03d}.md" not in concept_paths
