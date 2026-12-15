import asyncio
import json
from datetime import UTC, datetime

import pytest

from ragson_sdk.chunking.schemas import SentenceChunking
from ragson_sdk.chunks.schemas import Chunk, ConceptAttributes, ConceptFilter
from ragson_sdk.core.latency import recording_latency
from ragson_sdk.entity_graphs.adjacency import SearchableGraph, searchable_graph
from ragson_sdk.entity_graphs.builder import EntityGraphBuilder, EntityGraphBuildRequest
from ragson_sdk.entity_graphs.errors import EntityGraphMissingError
from ragson_sdk.entity_graphs.extraction import extraction_source_of
from ragson_sdk.entity_graphs.graph_cache import EntityGraphCache
from ragson_sdk.entity_graphs.normalization import cleaned_extraction
from ragson_sdk.entity_graphs.pagerank import personalized_pagerank
from ragson_sdk.entity_graphs.schemas import EntityGraph, GraphFact, GraphPassage
from ragson_sdk.knowledge.schemas import ConceptLink
from ragson_sdk.retrieval.fact_filter import FactFilter, FactFilterRequest
from ragson_sdk.retrieval.retrievers.entity_graph import EntityGraphRetriever
from ragson_sdk.retrieval.schemas import EntityGraphDetails, RetrievalRequest, RetrievalResult
from ragson_sdk.testing.embeddings import (
    EMBEDDING_DIMENSIONS,
    FakeEmbeddingModel,
    deterministic_vector,
)
from ragson_sdk.testing.graph_stores import FakeGraphStore
from ragson_sdk.testing.language_models import ScriptedLanguageModel
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.vector_stores.naming import CollectionNamer
from ragson_sdk.vector_stores.schemas import (
    CURRENT_RECORD_FORMAT_VERSION,
    CollectionManifest,
    VectorUpsertRequest,
)

NAMER = CollectionNamer(embedding_model_name="fake-embeddings", vector_store_connection_id="store")
MANIFEST = CollectionManifest(
    embedding_model="fake-embeddings",
    embedding_provider_type="openai",
    embedding_dimensions=EMBEDDING_DIMENSIONS,
    chunking=SentenceChunking(),
    last_ingested_at=datetime.now(UTC),
    record_format_version=CURRENT_RECORD_FORMAT_VERSION,
)
QUESTION = "Who founded Acme Tools?"


def _chunk(path: str, text: str, *, status: str = "stable") -> Chunk:
    return Chunk(
        chunk_id=f"{path}#0",
        knowledge_base_id="kb",
        concept_path=path,
        ordinal=0,
        text=text,
        content_hash=text,
        concept=ConceptAttributes(status=status),
    )


FOUNDER = _chunk("acme.md", "Acme Tools was founded by Ana Ruiz.")
BIRTH = _chunk("ana.md", "Ana Ruiz was born in Lima.", status="draft")
NOISE = _chunk("weather.md", "It rains a lot in the north of Scotland.")
CHUNKS = (FOUNDER, BIRTH, NOISE)
EXTRACTIONS = {
    extraction.chunk_key: extraction
    for extraction in (
        cleaned_extraction(
            extraction_source_of(FOUNDER).chunk_key,
            entities=(),
            facts=[["Acme Tools", "was founded by", "Ana Ruiz"]],
        ),
        cleaned_extraction(
            extraction_source_of(BIRTH).chunk_key,
            entities=(),
            facts=[["Ana Ruiz", "was born in", "Lima"]],
        ),
    )
}


async def _nothing() -> None:
    return None


async def _stores() -> tuple[FakeVectorStore, FakeGraphStore]:
    vector_store, graph_store = FakeVectorStore(), FakeGraphStore()
    await vector_store.upsert(
        VectorUpsertRequest(
            collection=NAMER.collection_for("kb"),
            chunks=CHUNKS,
            vectors=tuple(deterministic_vector(chunk.text) for chunk in CHUNKS),
            manifest=MANIFEST,
        )
    )
    await EntityGraphBuilder(
        embedding_model=FakeEmbeddingModel(), vector_store=vector_store, graph_store=graph_store
    ).build(
        EntityGraphBuildRequest(
            knowledge_base_id="kb",
            index_id="default",
            names=NAMER.entity_graph_for("kb"),
            index_manifest=MANIFEST,
            chunks=CHUNKS,
            extractions=EXTRACTIONS,
        ),
        before_replace=_nothing,
    )
    return vector_store, graph_store


async def _search(
    *,
    kept_facts: list[int] | None = None,
    top_k: int = 2,
    concept_filter: ConceptFilter | None = None,
) -> RetrievalResult:
    vector_store, graph_store = await _stores()
    fact_filter = (
        None
        if kept_facts is None
        else FactFilter(language_model=ScriptedLanguageModel([json.dumps(kept_facts)]))
    )
    return await EntityGraphRetriever(
        embedding_model=FakeEmbeddingModel(),
        vector_store=vector_store,
        graph_store=graph_store,
        graph_cache=EntityGraphCache(),
        collection_namer=NAMER,
        fact_filter=fact_filter,
    ).retrieve(
        RetrievalRequest(
            query=QUESTION,
            knowledge_base_ids=("kb",),
            top_k=top_k,
            concept_filter=concept_filter,
        )
    )


def _details(result: RetrievalResult) -> EntityGraphDetails:
    assert isinstance(result.details, EntityGraphDetails)
    return result.details


def test_the_ranking_matches_a_graph_of_five_nodes() -> None:
    # A line 0 - 1 - 2, with 3 beside 1, and 4 alone. The walk restarts at 0.
    neighbors = [[(1, 1.0)], [(0, 1.0), (2, 1.0), (3, 2.0)], [(1, 1.0)], [(1, 2.0)], []]

    shares = personalized_pagerank(neighbors, [1.0, 0, 0, 0, 0], damping=0.5)

    # Solved by hand: x1 = (x0 + x2 + x3) / 2, x2 = x1 / 8, x3 = x1 / 4, x0 = 1/2 + x1 / 8.
    x1 = 0.25 / (1 - 0.0625 - 0.0625 - 0.125)
    assert shares == pytest.approx([0.5 + x1 / 8, x1, x1 / 8, x1 / 4, 0.0], abs=1e-5)
    assert sum(shares) == pytest.approx(1.0, abs=1e-5)


def test_a_walk_without_a_start_reaches_nothing() -> None:
    assert personalized_pagerank([[(1, 1.0)], [(0, 1.0)]], [0.0, 0.0], damping=0.5) == [0.0, 0.0]


def test_a_link_between_two_documents_moves_score_from_one_to_the_other() -> None:
    graph = EntityGraph(
        passages=(
            GraphPassage(chunk_id="a", concept_path="a.md", entities=("IBM",)),
            GraphPassage(chunk_id="b", concept_path="b.md"),
        ),
        facts=(GraphFact(fact_id="f", subject="IBM", predicate="is", object="IBM"),),
    )

    def share_of_b(searchable: SearchableGraph) -> float:
        reset = [0.0] * len(searchable.neighbors)
        reset[searchable.node_by_entity["IBM"]] = 1.0
        shares = personalized_pagerank(searchable.neighbors, reset, damping=0.5)
        return shares[searchable.node_by_chunk_id["b"]]

    assert share_of_b(searchable_graph(graph)) == 0.0
    assert share_of_b(searchable_graph(graph, [ConceptLink(source="a.md", target="b.md")])) > 0.0


async def test_a_question_that_needs_two_documents_returns_a_passage_of_each() -> None:
    with recording_latency() as latency:
        result = await _search(kept_facts=[1])

    assert [chunk.concept_path for chunk in result.chunks] == ["acme.md", "ana.md"]
    assert result.chunks[0].score == 1.0
    assert result.chunks[0].signals.facts == ("Acme Tools was founded by Ana Ruiz",)
    assert result.chunks[1].signals.facts == ()
    details = _details(result)
    assert details.kept_facts == ("Acme Tools was founded by Ana Ruiz",)
    assert len(details.linked_facts) == 2
    assert details.entities == 3
    assert result.usage.calls == 1
    assert {"fact_search", "fact_filter", "graph_ranking", "graph_traversal"} <= set(
        latency.breakdown()
    )


async def test_no_useful_fact_falls_back_to_the_vector_search() -> None:
    result = await _search(kept_facts=[], top_k=3)

    assert _details(result).used_dense_fallback is True
    assert _details(result).kept_facts == ()
    assert result.chunks[0].concept_path == "acme.md"
    assert len(result.chunks) == 3


async def test_without_the_filter_every_linked_fact_starts_the_walk() -> None:
    details = _details(await _search())

    assert details.filter_latency_ms is None
    assert details.kept_facts == tuple(fact.text for fact in details.linked_facts)


async def test_the_concept_filter_applies_before_the_cut() -> None:
    result = await _search(top_k=1, concept_filter=ConceptFilter(statuses=("draft",)))

    assert [chunk.concept_path for chunk in result.chunks] == ["ana.md"]


async def test_an_index_without_a_graph_is_refused_by_name() -> None:
    with pytest.raises(EntityGraphMissingError, match="default"):
        await EntityGraphRetriever(
            embedding_model=FakeEmbeddingModel(),
            vector_store=FakeVectorStore(),
            graph_store=FakeGraphStore(),
            graph_cache=EntityGraphCache(),
            collection_namer=NAMER,
            fact_filter=None,
        ).retrieve(RetrievalRequest(query=QUESTION, knowledge_base_ids=("kb",), top_k=2))


@pytest.mark.parametrize(
    ("answer", "kept"),
    [("[2, 1, 2, 9]", (1, 0)), ("[]", ()), ("I keep them all", (0, 1, 2))],
)
async def test_the_fact_filter_reads_its_answer(answer: str, kept: tuple[int, ...]) -> None:
    fact_filter = FactFilter(language_model=ScriptedLanguageModel([answer]))

    result = await fact_filter.filter(
        FactFilterRequest(question=QUESTION, facts=("one", "two", "three"))
    )

    assert result.kept_positions == kept


async def test_searches_at_the_same_time_load_a_graph_once() -> None:
    cache = EntityGraphCache()
    graph = searchable_graph(EntityGraph(passages=()))
    loads: list[str] = []

    async def load() -> SearchableGraph:
        loads.append("load")
        await asyncio.sleep(0)
        return graph

    await asyncio.gather(*(cache.graph("g", version="1", load=load) for _ in range(5)))
    assert len(loads) == 1

    await cache.graph("g", version="2", load=load)
    assert len(loads) == 2


async def test_a_knowledge_base_without_a_kept_fact_keeps_its_vector_passages() -> None:
    vector_store, graph_store = await _stores()
    other_names = NAMER.entity_graph_for("other")
    answer = _chunk("other.md", QUESTION).model_copy(update={"knowledge_base_id": "other"})
    await vector_store.upsert(
        VectorUpsertRequest(
            collection=NAMER.collection_for("other"),
            chunks=(answer,),
            vectors=(deterministic_vector(answer.text),),
            manifest=MANIFEST,
        )
    )
    unrelated = cleaned_extraction(
        extraction_source_of(answer).chunk_key, entities=(), facts=[["Zz", "qq", "Xx"]]
    )
    await EntityGraphBuilder(
        embedding_model=FakeEmbeddingModel(), vector_store=vector_store, graph_store=graph_store
    ).build(
        EntityGraphBuildRequest(
            knowledge_base_id="other",
            index_id="default",
            names=other_names,
            index_manifest=MANIFEST,
            chunks=(answer,),
            extractions={unrelated.chunk_key: unrelated},
        ),
        before_replace=_nothing,
    )

    result = await EntityGraphRetriever(
        embedding_model=FakeEmbeddingModel(),
        vector_store=vector_store,
        graph_store=graph_store,
        graph_cache=EntityGraphCache(),
        collection_namer=NAMER,
        fact_filter=FactFilter(language_model=ScriptedLanguageModel(["[1]"])),
    ).retrieve(RetrievalRequest(query=QUESTION, knowledge_base_ids=("kb", "other"), top_k=3))

    assert {chunk.knowledge_base_id for chunk in result.chunks} == {"kb", "other"}
