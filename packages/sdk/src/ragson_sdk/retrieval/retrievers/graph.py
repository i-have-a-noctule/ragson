import math
from collections.abc import Sequence
from time import perf_counter
from typing import override

from ragson_sdk.chunks.building import ChunkIdentity, chunk_identity, retrieved
from ragson_sdk.chunks.schemas import Chunk, ChunkSignals, RetrievedChunk
from ragson_sdk.core.latency import elapsed_milliseconds_since, measure_latency
from ragson_sdk.core.ranking import ranked_by_relevance
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.graph_stores.errors import KnowledgeGraphMissingError
from ragson_sdk.graph_stores.schemas import GraphNeighborhood, GraphNode, NeighborhoodRequest
from ragson_sdk.retrieval.base import Retriever
from ragson_sdk.retrieval.schemas import (
    GraphExpansionDetails,
    GraphRetrievalConfig,
    KnowledgeBaseExpansion,
    Ranking,
    RetrievalRequest,
    RetrieverName,
)
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.naming import CollectionNamer
from ragson_sdk.vector_stores.schemas import ChunkFetchRequest

SEED_HOPS = 0
MINIMUM_EXPANSION_HOPS = 1
UNKNOWN_HOPS_SCORE = 0.0
MAXIMUM_EXPANDED_CONCEPTS = 100
# The smallest drop that keeps the chosen order once the base sorts by score.
RANK_SCORE_STEP = 1e-6


def nearest_concepts(
    nodes: Sequence[GraphNode], maximum: int = MAXIMUM_EXPANDED_CONCEPTS
) -> tuple[GraphNode, ...]:
    return tuple(sorted(nodes, key=lambda node: (node.hops, node.path))[:maximum])


def _neighbor_order(chunk: RetrievedChunk) -> tuple[float, float, str, str]:
    hops = chunk.signals.graph_hops
    return (
        math.inf if hops is None else float(hops),
        -chunk.score,
        chunk.concept_path,
        chunk.chunk_id,
    )


def _with_descending_scores(order: Sequence[RetrievedChunk]) -> tuple[RetrievedChunk, ...]:
    ranked: list[RetrievedChunk] = []
    for chunk in order:
        score = chunk.score
        if ranked:
            previous = ranked[-1]
            score = min(score, previous.score)
            sorts_before_previous = score == previous.score and chunk.chunk_id <= previous.chunk_id
            if sorts_before_previous:
                score = max(previous.score - RANK_SCORE_STEP, 0.0)
        ranked.append(chunk if score == chunk.score else chunk.model_copy(update={"score": score}))
    return tuple(ranked)


def graph_ranking(
    seeds: Sequence[RetrievedChunk], neighbors: Sequence[RetrievedChunk], *, top_k: int
) -> tuple[RetrievedChunk, ...]:
    """Seeds by relevance, then neighbors by hops, score and path.

    One place of the top_k goes to the first neighbor, so the walk reaches the answer even when
    the seeds alone fill it. A score never rises above the one ranked before it.
    """
    ordered_seeds = ranked_by_relevance(seeds)
    ordered_neighbors = tuple(sorted(neighbors, key=_neighbor_order))
    seeds_ahead = min(len(ordered_seeds), top_k - 1)
    return _with_descending_scores(
        (
            *ordered_seeds[:seeds_ahead],
            *ordered_neighbors[:1],
            *ordered_seeds[seeds_ahead:],
            *ordered_neighbors[1:],
        )
    )


def _seed_paths_in(
    knowledge_base_id: str, seed_chunks: Sequence[RetrievedChunk]
) -> tuple[str, ...]:
    return tuple(
        sorted(
            {
                chunk.concept_path
                for chunk in seed_chunks
                if chunk.knowledge_base_id == knowledge_base_id
            }
        )
    )


def _reaching_seed_scores(
    neighborhood: GraphNeighborhood, seed_scores: dict[str, float]
) -> dict[str, float]:
    """The best score of a seed that reaches each concept in as few hops as the store reports."""
    linked_paths: dict[str, set[str]] = {}
    for link in neighborhood.links:
        linked_paths.setdefault(link.source, set()).add(link.target)
        linked_paths.setdefault(link.target, set()).add(link.source)
    hops_by_path = {node.path: node.hops for node in neighborhood.nodes}
    reaching_scores = dict(seed_scores)
    for node in sorted(neighborhood.nodes, key=lambda node: node.hops):
        if node.path in reaching_scores:
            continue
        previous_hop_scores = [
            reaching_scores[path]
            for path in linked_paths.get(node.path, set())
            if path in reaching_scores and hops_by_path.get(path, SEED_HOPS) < node.hops
        ]
        if previous_hop_scores:
            reaching_scores[node.path] = max(previous_hop_scores)
    return reaching_scores


class GraphRetriever(Retriever):
    name = RetrieverName.GRAPH

    def __init__(
        self,
        *,
        seed_retriever: Retriever,
        vector_store: VectorStore,
        graph_store: GraphStore,
        collection_namer: CollectionNamer,
        config: GraphRetrievalConfig | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._seed_retriever = seed_retriever
        self._vector_store = vector_store
        self._graph_store = graph_store
        self._collection_namer = collection_namer
        self._config = config or GraphRetrievalConfig()

    @override
    async def _retrieve(self, request: RetrievalRequest) -> Ranking:
        seed_chunk_count = self._config.seed_chunk_count_per_knowledge_base * len(
            request.knowledge_base_ids
        )
        seed_result = await self._seed_retriever.retrieve(
            request.model_copy(update={"top_k": seed_chunk_count})
        )
        seed_chunks = seed_result.chunks
        if not seed_chunks:
            return Ranking(
                candidates=(),
                details=self._details((), 0, 0, seed_result.latency_ms, 0.0),
                usage=seed_result.usage,
            )
        chunks_by_identity = {
            chunk_identity(chunk): chunk.model_copy(
                update={"signals": chunk.signals.model_copy(update={"graph_hops": SEED_HOPS})}
            )
            for chunk in seed_chunks
        }
        maximum_seed_score = max(chunk.score for chunk in seed_chunks)
        expansion_started = perf_counter()
        expansions = [
            await self._expand_knowledge_base(
                knowledge_base_id,
                request.index_id,
                seed_chunks,
                maximum_seed_score,
                chunks_by_identity,
            )
            for knowledge_base_id in request.knowledge_base_ids
        ]
        expansion_latency_ms = elapsed_milliseconds_since(expansion_started)
        seed_identities = {chunk_identity(chunk) for chunk in seed_chunks}
        candidates = graph_ranking(
            [
                chunk
                for identity, chunk in chunks_by_identity.items()
                if identity in seed_identities
            ],
            [
                chunk
                for identity, chunk in chunks_by_identity.items()
                if identity not in seed_identities
            ],
            top_k=request.top_k,
        )
        return Ranking(
            candidates=candidates,
            details=self._details(
                tuple(path for expansion in expansions for path in expansion.seed_paths),
                sum(expansion.nodes for expansion in expansions),
                sum(expansion.links for expansion in expansions),
                seed_result.latency_ms,
                expansion_latency_ms,
            ),
            usage=seed_result.usage,
        )

    async def _expand_knowledge_base(
        self,
        knowledge_base_id: str,
        index_id: str,
        seed_chunks: Sequence[RetrievedChunk],
        maximum_seed_score: float,
        chunks_by_identity: dict[ChunkIdentity, RetrievedChunk],
    ) -> KnowledgeBaseExpansion:
        seed_paths = _seed_paths_in(knowledge_base_id, seed_chunks)
        qualified_seed_paths = tuple(f"{knowledge_base_id}/{path}" for path in seed_paths)
        has_walkable_seeds = bool(seed_paths) and self._config.max_hops > 0
        if not has_walkable_seeds:
            return KnowledgeBaseExpansion(seed_paths=qualified_seed_paths, nodes=0, links=0)
        with measure_latency("graph_traversal"):
            neighborhood = await self._graph_store.neighborhood(
                NeighborhoodRequest(
                    knowledge_base_id=knowledge_base_id,
                    seed_paths=seed_paths,
                    max_hops=self._config.max_hops,
                )
            )
        await self._ensure_graph_exists(knowledge_base_id, neighborhood)
        kept_nodes = nearest_concepts(neighborhood.nodes)
        hops_by_path = {node.path: node.hops for node in kept_nodes}
        was_cut = len(kept_nodes) < len(neighborhood.nodes)
        link_count = (
            sum(
                1
                for link in neighborhood.links
                if link.source in hops_by_path and link.target in hops_by_path
            )
            if was_cut
            else len(neighborhood.links)
        )
        seed_scores: dict[str, float] = {}
        for chunk in seed_chunks:
            if chunk.knowledge_base_id == knowledge_base_id:
                seed_scores[chunk.concept_path] = max(
                    chunk.score, seed_scores.get(chunk.concept_path, 0.0)
                )
        reaching_scores = _reaching_seed_scores(neighborhood, seed_scores)
        with measure_latency("document_fetch"):
            concept_chunks = await self._vector_store.fetch(
                ChunkFetchRequest(
                    collection=self._collection_namer.collection_for(knowledge_base_id, index_id),
                    concept_paths=tuple(hops_by_path),
                )
            )
        for chunk in concept_chunks:
            identity = chunk_identity(chunk)
            if identity not in chunks_by_identity:
                chunks_by_identity[identity] = self._neighbor_chunk(
                    chunk,
                    hops_by_path.get(chunk.concept_path),
                    reaching_scores.get(chunk.concept_path, maximum_seed_score),
                )
        return KnowledgeBaseExpansion(
            seed_paths=qualified_seed_paths,
            nodes=len(kept_nodes),
            links=link_count,
        )

    # A walk with no link is also what an empty graph returns, so only then is the store asked.
    async def _ensure_graph_exists(
        self, knowledge_base_id: str, neighborhood: GraphNeighborhood
    ) -> None:
        if neighborhood.links:
            return
        if knowledge_base_id not in await self._graph_store.list_knowledge_base_ids():
            raise KnowledgeGraphMissingError(knowledge_base_id=knowledge_base_id)

    def _neighbor_chunk(
        self, chunk: Chunk, hops: int | None, reaching_seed_score: float
    ) -> RetrievedChunk:
        if hops is None:
            return retrieved(chunk, score=UNKNOWN_HOPS_SCORE)
        # A seed concept's other chunks come back at hop 0 but were not matched by the seed
        # retriever, so they decay one step; otherwise they tie their seed's score.
        return retrieved(
            chunk,
            score=reaching_seed_score
            * self._config.neighbor_score_decay ** max(hops, MINIMUM_EXPANSION_HOPS),
            signals=ChunkSignals(graph_hops=hops),
        )

    def _details(
        self,
        seed_paths: tuple[str, ...],
        expanded_nodes: int,
        links: int,
        seed_latency_ms: float,
        expansion_latency_ms: float,
    ) -> GraphExpansionDetails:
        return GraphExpansionDetails(
            seed_paths=seed_paths,
            expanded_nodes=expanded_nodes,
            links=links,
            max_hops=self._config.max_hops,
            neighbor_score_decay=self._config.neighbor_score_decay,
            seed_latency_ms=seed_latency_ms,
            expansion_latency_ms=expansion_latency_ms,
        )
