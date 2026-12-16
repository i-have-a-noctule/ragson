from collections import defaultdict
from collections.abc import Sequence
from datetime import UTC, datetime
from functools import partial
from time import perf_counter
from typing import override

from ragson_sdk.chunks.building import retrieved
from ragson_sdk.chunks.schemas import Chunk, ChunkSignals, RetrievedChunk
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.latency import elapsed_milliseconds_since, measure_latency
from ragson_sdk.core.ranking import unit_interval
from ragson_sdk.core.schemas import FrozenModel, ModelUsage
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.embeddings.schemas import EmbeddingRequest, EmbeddingVector
from ragson_sdk.entity_graphs.adjacency import SearchableGraph, searchable_graph
from ragson_sdk.entity_graphs.errors import EntityGraphMissingError
from ragson_sdk.entity_graphs.graph_cache import EntityGraphCache
from ragson_sdk.entity_graphs.pagerank import personalized_pagerank
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.graph_stores.schemas import NeighborhoodRequest
from ragson_sdk.retrieval.base import Retriever
from ragson_sdk.retrieval.fact_filter import FactFilter, FactFilterRequest
from ragson_sdk.retrieval.schemas import (
    EntityGraphDetails,
    EntityGraphRetrievalConfig,
    LinkedFact,
    Ranking,
    RetrievalRequest,
    RetrieverName,
)
from ragson_sdk.retrieval.vector_search import query_vector_for, search_index
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.naming import CollectionNamer, EntityGraphNames
from ragson_sdk.vector_stores.schemas import (
    ChunkFetchRequest,
    CollectionManifest,
    VectorQueryRequest,
)

# The vector search also starts the walk, so it reaches past the passages of the answer.
MINIMUM_DENSE_PASSAGES = 50
MAXIMUM_SEED_ENTITIES = 5
# A filter can refuse any passage, so the fetch goes on until enough of them pass it.
PASSAGES_PER_FETCH = 50
DIRECT_LINKS = 1


class _MatchedFact(FrozenModel):
    knowledge_base_id: str
    fact_id: str
    text: str
    score: float


class _RankedPassage(FrozenModel):
    chunk_id: str
    concept_path: str
    share: float
    facts: tuple[str, ...]


class EntityGraphRetriever(Retriever):
    """Starts at the facts that match the question, walks the graph, returns whole passages."""

    name = RetrieverName.ENTITY_GRAPH

    def __init__(
        self,
        *,
        embedding_model: EmbeddingModel,
        vector_store: VectorStore,
        graph_store: GraphStore,
        graph_cache: EntityGraphCache,
        collection_namer: CollectionNamer,
        fact_filter: FactFilter | None,
        config: EntityGraphRetrievalConfig | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._embedding_model = embedding_model
        self._vector_store = vector_store
        self._graph_store = graph_store
        self._graph_cache = graph_cache
        self._collection_namer = collection_namer
        self._fact_filter = fact_filter
        self._config = config or EntityGraphRetrievalConfig()

    @override
    async def _retrieve(self, request: RetrievalRequest) -> Ranking:
        link_started = perf_counter()
        with measure_latency("query_embedding"):
            embedding = await self._embedding_model.embed(
                EmbeddingRequest(texts=(request.query,), input_type="query")
            )
        query_vector = embedding.vectors[0]
        with measure_latency("fact_search"):
            linked = await self._linked_facts(request, query_vector)
        link_latency_ms = elapsed_milliseconds_since(link_started)
        kept, filter_usage, filter_latency_ms = await self._helpful_facts(request.query, linked)
        rank_started = perf_counter()
        with measure_latency("vector_search"):
            dense = await self._dense_passages(request, query_vector)
        details = EntityGraphDetails(
            linked_facts=tuple(
                LinkedFact(text=fact.text, score=unit_interval(fact.score)) for fact in linked
            ),
            kept_facts=tuple(fact.text for fact in kept),
            used_dense_fallback=not kept,
            link_latency_ms=link_latency_ms,
            filter_latency_ms=filter_latency_ms,
            filter_model=(
                self._fact_filter.model_name
                if self._fact_filter is not None and filter_latency_ms is not None
                else None
            ),
            filter_usage=filter_usage,
            rank_latency_ms=elapsed_milliseconds_since(rank_started),
        )
        usage = embedding.usage.plus(filter_usage)
        if not kept:
            return Ranking(candidates=dense, details=details, usage=usage)
        candidates, entities, edges = await self._graph_candidates(request, kept, dense)
        return Ranking(
            candidates=candidates,
            details=details.model_copy(
                update={
                    "entities": entities,
                    "edges": edges,
                    "rank_latency_ms": elapsed_milliseconds_since(rank_started),
                }
            ),
            usage=usage,
        )

    async def _graph_candidates(
        self,
        request: RetrievalRequest,
        kept: Sequence[_MatchedFact],
        dense: Sequence[RetrievedChunk],
    ) -> tuple[tuple[RetrievedChunk, ...], int, int]:
        """The passages of every knowledge base, with the entities and edges of their graphs."""
        candidates: list[RetrievedChunk] = []
        best_fact_score = max(fact.score for fact in kept)
        best_dense_score = max((chunk.score for chunk in dense), default=0.0)
        entities = edges = 0
        for knowledge_base_id in request.knowledge_base_ids:
            graph = await self._graph(knowledge_base_id, request.index_id)
            entities += graph.entities
            edges += graph.edges
            facts = [fact for fact in kept if fact.knowledge_base_id == knowledge_base_id]
            dense_here = [chunk for chunk in dense if chunk.knowledge_base_id == knowledge_base_id]
            if not facts:
                candidates.extend(_relative_to_best(dense_here, best_dense_score))
                continue
            candidates.extend(
                await self._walked_passages(
                    request,
                    knowledge_base_id,
                    graph,
                    facts,
                    dense_here,
                    # Each graph ranks alone, so its best fact places it among the others.
                    scale=max(fact.score for fact in facts) / best_fact_score,
                )
            )
        return tuple(candidates), entities, edges

    async def _linked_facts(
        self, request: RetrievalRequest, query_vector: EmbeddingVector
    ) -> tuple[_MatchedFact, ...]:
        facts: list[_MatchedFact] = []
        for knowledge_base_id in request.knowledge_base_ids:
            names = self._collection_namer.entity_graph_for(knowledge_base_id, request.index_id)
            manifest = await self._facts_manifest(names, knowledge_base_id, request.index_id)
            matches = await self._vector_store.query(
                VectorQueryRequest(
                    collection=names.facts_collection,
                    vector=query_vector_for(names.facts_collection, manifest, query_vector),
                    top_k=self._config.linked_fact_count,
                )
            )
            facts.extend(
                _MatchedFact(
                    knowledge_base_id=knowledge_base_id,
                    fact_id=match.chunk_id,
                    text=match.text,
                    score=match.score,
                )
                # A fact with no similarity can not start a walk.
                for match in matches
                if match.score > 0
            )
        facts.sort(key=lambda fact: -fact.score)
        return tuple(facts[: self._config.linked_fact_count])

    async def _helpful_facts(
        self, question: str, linked: tuple[_MatchedFact, ...]
    ) -> tuple[tuple[_MatchedFact, ...], ModelUsage, float | None]:
        if self._fact_filter is None or not linked:
            return linked, ModelUsage(), None
        started = perf_counter()
        with measure_latency("fact_filter"):
            filtered = await self._fact_filter.filter(
                FactFilterRequest(question=question, facts=tuple(fact.text for fact in linked))
            )
        return (
            tuple(linked[position] for position in filtered.kept_positions),
            filtered.usage,
            elapsed_milliseconds_since(started),
        )

    async def _dense_passages(
        self, request: RetrievalRequest, query_vector: EmbeddingVector
    ) -> tuple[RetrievedChunk, ...]:
        dense_request = request.model_copy(
            update={"top_k": max(request.top_k, MINIMUM_DENSE_PASSAGES)}
        )
        return tuple(
            [
                chunk
                for knowledge_base_id in request.knowledge_base_ids
                for chunk in await search_index(
                    self._vector_store,
                    self._collection_namer.collection_for(knowledge_base_id, request.index_id),
                    dense_request,
                    query_vector,
                    rescores_quantized=self._config.rescores_quantized,
                )
            ]
        )

    async def _graph(self, knowledge_base_id: str, index_id: str) -> SearchableGraph:
        names = self._collection_namer.entity_graph_for(knowledge_base_id, index_id)
        with measure_latency("graph_traversal"):
            manifest = await self._facts_manifest(names, knowledge_base_id, index_id)
            return await self._graph_cache.graph(
                names.graph_id,
                version=manifest.last_ingested_at.isoformat(),
                load=partial(self._loaded_graph, knowledge_base_id, index_id, names.graph_id),
            )

    async def _facts_manifest(
        self, names: EntityGraphNames, knowledge_base_id: str, index_id: str
    ) -> CollectionManifest:
        manifest = await self._vector_store.read_manifest(names.facts_collection)
        if manifest is None:
            raise EntityGraphMissingError(knowledge_base_id=knowledge_base_id, index_id=index_id)
        return manifest

    async def _loaded_graph(
        self, knowledge_base_id: str, index_id: str, graph_id: str
    ) -> SearchableGraph:
        graph = await self._graph_store.entity_graph(graph_id)
        if graph is None:
            raise EntityGraphMissingError(knowledge_base_id=knowledge_base_id, index_id=index_id)
        documents = tuple(dict.fromkeys(passage.concept_path for passage in graph.passages))
        neighborhood = await self._graph_store.neighborhood(
            NeighborhoodRequest(
                knowledge_base_id=knowledge_base_id, seed_paths=documents, max_hops=DIRECT_LINKS
            )
        )
        return await run_blocking(
            BlockingPool.FILES_AND_CPU, searchable_graph, graph, neighborhood.links
        )

    async def _walked_passages(
        self,
        request: RetrievalRequest,
        knowledge_base_id: str,
        graph: SearchableGraph,
        facts: Sequence[_MatchedFact],
        dense: Sequence[RetrievedChunk],
        *,
        scale: float,
    ) -> list[RetrievedChunk]:
        with measure_latency("graph_ranking"):
            ranked = await run_blocking(
                BlockingPool.FILES_AND_CPU, _ranked_passages, graph, facts, dense, self._config
            )
        if not ranked:
            return []
        best_share = ranked[0].share
        passages: list[RetrievedChunk] = []
        with measure_latency("document_fetch"):
            for start in range(0, len(ranked), PASSAGES_PER_FETCH):
                window = ranked[start : start + PASSAGES_PER_FETCH]
                chunks = await self._allowed_chunks(request, knowledge_base_id, window)
                passages.extend(
                    retrieved(
                        chunks[passage.chunk_id],
                        score=unit_interval(scale * passage.share / best_share),
                        signals=ChunkSignals(facts=passage.facts),
                    )
                    for passage in window
                    if passage.chunk_id in chunks
                )
                if len(passages) >= request.top_k:
                    break
        return passages

    async def _allowed_chunks(
        self, request: RetrievalRequest, knowledge_base_id: str, passages: Sequence[_RankedPassage]
    ) -> dict[str, Chunk]:
        """The chunks that pass the concept filter. The base filters too, but only after the cut."""
        fetched = await self._vector_store.fetch(
            ChunkFetchRequest(
                collection=self._collection_namer.collection_for(
                    knowledge_base_id, request.index_id
                ),
                concept_paths=tuple(dict.fromkeys(passage.concept_path for passage in passages)),
            )
        )
        now = datetime.now(UTC)
        concept_filter = request.concept_filter
        return {
            chunk.chunk_id: chunk
            for chunk in fetched
            if concept_filter is None or concept_filter.matches(chunk, now=now)
        }


def _ranked_passages(
    graph: SearchableGraph,
    facts: Sequence[_MatchedFact],
    dense: Sequence[RetrievedChunk],
    config: EntityGraphRetrievalConfig,
) -> list[_RankedPassage]:
    reset = [0.0] * len(graph.neighbors)
    for entity, weight in _seed_entities(graph, facts):
        reset[graph.node_by_entity[entity]] = weight
    for chunk, weight in _scaled_dense(dense):
        node = graph.node_by_chunk_id.get(chunk.chunk_id)
        if node is not None:
            reset[node] = weight * config.passage_seed_weight
    shares = personalized_pagerank(graph.neighbors, reset, damping=config.damping)
    matched_facts = [
        (fact.text, {stored.subject, stored.object})
        for fact in facts
        if (stored := graph.fact_by_id.get(fact.fact_id)) is not None
    ]
    reached = [
        (passage, share)
        for passage, share in zip(graph.passages, shares, strict=False)
        if share > 0
    ]
    reached.sort(key=lambda passage_share: -passage_share[1])
    return [
        _RankedPassage(
            chunk_id=passage.chunk_id,
            concept_path=passage.concept_path,
            share=share,
            facts=tuple(text for text, ends in matched_facts if ends.issubset(passage.entities)),
        )
        for passage, share in reached
    ]


def _seed_entities(
    graph: SearchableGraph, facts: Sequence[_MatchedFact]
) -> list[tuple[str, float]]:
    """A fact gives its score to its two entities. An entity in many passages says less, so its
    score is divided by the passages that hold it."""
    weight_by_entity: defaultdict[str, float] = defaultdict(float)
    for fact in facts:
        stored = graph.fact_by_id.get(fact.fact_id)
        for entity in {stored.subject, stored.object} if stored is not None else ():
            passage_count = max(graph.passage_count_by_entity.get(entity, 0), 1)
            weight_by_entity[entity] += fact.score / passage_count
    ordered = sorted(weight_by_entity.items(), key=lambda weighted: (-weighted[1], weighted[0]))
    return ordered[:MAXIMUM_SEED_ENTITIES]


def _relative_to_best(chunks: Sequence[RetrievedChunk], best_score: float) -> list[RetrievedChunk]:
    """The vector passages of a knowledge base with no kept fact, beside the walks of the others:
    a walk gives its best passage 1, so the best vector match gets 1 too."""
    if best_score <= 0:
        return []
    return [
        chunk.model_copy(update={"score": unit_interval(chunk.score / best_score)})
        for chunk in chunks
    ]


def _scaled_dense(dense: Sequence[RetrievedChunk]) -> list[tuple[RetrievedChunk, float]]:
    """The vector scores between 0 and 1, because the raw ones sit close together."""
    if not dense:
        return []
    lowest = min(chunk.score for chunk in dense)
    spread = max(chunk.score for chunk in dense) - lowest
    if spread == 0:
        return [(chunk, 1.0) for chunk in dense]
    return [(chunk, (chunk.score - lowest) / spread) for chunk in dense]
