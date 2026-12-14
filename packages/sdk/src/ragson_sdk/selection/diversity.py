import math
from collections import defaultdict
from collections.abc import Mapping, Sequence

from ragson_sdk.chunks.building import ChunkIdentity, chunk_identity
from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.latency import measure_latency
from ragson_sdk.embeddings.schemas import EmbeddingVector
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.naming import CollectionNamer
from ragson_sdk.vector_stores.schemas import ChunkVectorsRequest

NO_SIMILARITY = 0.0
FULL_RELEVANCE = 1.0


class PassageDiversifier:
    """Orders passages by maximal marginal relevance: each one loses what a chosen one repeats."""

    def __init__(
        self,
        *,
        vector_store: VectorStore,
        collection_namer: CollectionNamer,
        index_id: str,
        diversity: float,
    ) -> None:
        self._vector_store = vector_store
        self._collection_namer = collection_namer
        self._index_id = index_id
        self._diversity = diversity

    async def diversified(self, passages: Sequence[RetrievedChunk]) -> tuple[RetrievedChunk, ...]:
        if len(passages) <= 1:
            return tuple(passages)
        with measure_latency("vector_fetch"):
            vectors = await self._normalized_vectors(passages)
        with measure_latency("passage_diversity"):
            return await run_blocking(
                BlockingPool.FILES_AND_CPU,
                marginal_relevance_order,
                passages,
                vectors,
                self._diversity,
            )

    async def _normalized_vectors(
        self, passages: Sequence[RetrievedChunk]
    ) -> dict[ChunkIdentity, EmbeddingVector]:
        chunk_ids_by_knowledge_base: defaultdict[str, list[str]] = defaultdict(list)
        for passage in passages:
            chunk_ids_by_knowledge_base[passage.knowledge_base_id].append(passage.chunk_id)
        normalized_vectors: dict[ChunkIdentity, EmbeddingVector] = {}
        for knowledge_base_id, chunk_ids in chunk_ids_by_knowledge_base.items():
            vectors_by_chunk_id = await self._vector_store.vectors_of(
                ChunkVectorsRequest(
                    collection=self._collection_namer.collection_for(
                        knowledge_base_id, self._index_id
                    ),
                    chunk_ids=tuple(chunk_ids),
                )
            )
            normalized_vectors.update(
                ((knowledge_base_id, chunk_id), _normalized(vector))
                for chunk_id, vector in vectors_by_chunk_id.items()
            )
        return normalized_vectors


def marginal_relevance_order(
    passages: Sequence[RetrievedChunk],
    vectors: Mapping[ChunkIdentity, EmbeddingVector],
    diversity: float,
) -> tuple[RetrievedChunk, ...]:
    """Equal values keep the input order, and a passage without a vector repeats nothing."""
    relevances = _scaled_relevances(passages)
    passage_vectors = [vectors.get(chunk_identity(passage)) for passage in passages]
    highest_similarities = [NO_SIMILARITY] * len(passages)
    remaining = list(range(len(passages)))
    ordered: list[RetrievedChunk] = []
    while remaining:
        marginal_relevances = {
            position: (1 - diversity) * relevances[position]
            - diversity * highest_similarities[position]
            for position in remaining
        }
        chosen = max(remaining, key=marginal_relevances.__getitem__)
        remaining.remove(chosen)
        ordered.append(passages[chosen])
        for position in remaining:
            highest_similarities[position] = max(
                highest_similarities[position],
                _similarity(passage_vectors[position], passage_vectors[chosen]),
            )
    return tuple(ordered)


def _scaled_relevances(passages: Sequence[RetrievedChunk]) -> list[float]:
    """Scores of one pool can sit in a narrow band, and similarity would then always win."""
    scores = [passage.score for passage in passages]
    lowest, highest = min(scores), max(scores)
    if highest == lowest:
        return [FULL_RELEVANCE] * len(scores)
    return [(score - lowest) / (highest - lowest) for score in scores]


def _similarity(first: EmbeddingVector | None, second: EmbeddingVector | None) -> float:
    if first is None or second is None:
        return NO_SIMILARITY
    return math.sumprod(first, second)


def _normalized(vector: EmbeddingVector) -> EmbeddingVector:
    norm = math.hypot(*vector)
    return tuple(component / norm for component in vector) if norm else vector
