import asyncio
from array import array
from collections.abc import Awaitable, Callable, Sequence
from datetime import UTC, datetime
from functools import partial
from hashlib import sha256

from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.batching import batched
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.cancellation import finish_before_cancel
from ragson_sdk.core.fan_out import MAXIMUM_FAN_OUT_CALLS, fan_out
from ragson_sdk.core.logging import get_logger
from ragson_sdk.core.progress import ProgressListener, ProgressUpdate, ignore_progress
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.embeddings.schemas import EmbeddingRequest
from ragson_sdk.embeddings.shortening import shortened
from ragson_sdk.entity_graphs.assembly import assembled_graph
from ragson_sdk.entity_graphs.errors import EntityGraphEmptyError, raise_if_stop_requested
from ragson_sdk.entity_graphs.schemas import ChunkExtraction, EntityGraph, SimilarEntities
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.graph_stores.schemas import EntityGraphWriteRequest
from ragson_sdk.ingestion.index_options import VectorQuantization
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.noop import NoopTracingRuntime
from ragson_sdk.tracing.schemas import SpanRequest
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.naming import EntityGraphNames
from ragson_sdk.vector_stores.schemas import (
    CollectionManifest,
    VectorQueryRequest,
    VectorUpsertRequest,
)

logger = get_logger(__name__)

ENTITY_GRAPH_STEP_EMBEDDING = "embedding_facts"
ENTITY_GRAPH_STEP_CONNECTING = "connecting_names"
ENTITY_GRAPH_STEP_WRITING = "writing_graph"
TEXTS_PER_BATCH = 256
MINIMUM_SIMILARITY = 0.8
# More neighbors than this means a name that says little, such as a year.
MAXIMUM_SIMILAR_ENTITIES = 20
VISIBILITY_CHECKS = 30
VISIBILITY_CHECK_INTERVAL_SECONDS = 1.0
# A fact or a name is no document, so every record carries the same path.
RECORD_CONCEPT_PATH = "entity_graph"

# Four bytes per component: a tuple of floats takes eight times as much memory.
CompactVector = array


class EntityGraphBuildRequest(FrozenModel):
    knowledge_base_id: str
    index_id: str
    names: EntityGraphNames
    # The manifest of the index: the facts use its embedding model and its vector size.
    index_manifest: CollectionManifest
    chunks: tuple[Chunk, ...]
    extractions: dict[str, ChunkExtraction]


class EntityGraphSize(FrozenModel):
    entities: int
    facts: int


class _Record(FrozenModel):
    record_id: str
    text: str


class EntityGraphBuilder:
    """Turns the saved extractions of an index into its graph. It calls only the embedding model."""

    def __init__(
        self,
        *,
        embedding_model: EmbeddingModel,
        vector_store: VectorStore,
        graph_store: GraphStore,
        tracing: TracingRuntime | None = None,
    ) -> None:
        self._embedding_model = embedding_model
        self._vector_store = vector_store
        self._graph_store = graph_store
        self._tracing = tracing if tracing is not None else NoopTracingRuntime()

    async def build(
        self,
        request: EntityGraphBuildRequest,
        *,
        before_replace: Callable[[], Awaitable[None]],
        progress: ProgressListener = ignore_progress,
        stop_requested: asyncio.Event | None = None,
    ) -> EntityGraphSize:
        """Calls `before_replace` right before the old graph goes, so its owner can retire it."""
        graph = await run_blocking(
            BlockingPool.FILES_AND_CPU, assembled_graph, request.chunks, request.extractions
        )
        if not graph.facts:
            raise EntityGraphEmptyError(index_id=request.index_id)
        entities = graph.entities
        with self._tracing.span(
            SpanRequest(
                name="entity_graph.build",
                metadata={"entities": len(entities), "facts": len(graph.facts)},
            )
        ):
            name_records = [_Record(record_id=_name_id(name), text=name) for name in entities]
            fact_records = [_Record(record_id=fact.fact_id, text=fact.text) for fact in graph.facts]
            vectors = await self._embedded(
                [*name_records, *fact_records],
                dimensions=request.index_manifest.embedding_dimensions,
                progress=progress,
                stop_requested=stop_requested,
            )
            name_vectors = vectors[: len(name_records)]
            fact_vectors = vectors[len(name_records) :]
            # No search reads the names, so they can change while the old graph still answers.
            await self._replace_collection(
                request.names.names_collection, name_records, name_vectors, request
            )
            similar = await self._similar_entities(
                request.names.names_collection,
                entities,
                name_vectors,
                progress=progress,
                stop_requested=stop_requested,
            )
            progress(ProgressUpdate(step=ENTITY_GRAPH_STEP_WRITING, done=0, total=1))
            raise_if_stop_requested(stop_requested)
            # A cancel between the two would leave the facts of one graph beside the other graph.
            await finish_before_cancel(
                self._replace_graph(
                    request,
                    graph.model_copy(update={"similar": similar}),
                    fact_records,
                    fact_vectors,
                    before_replace,
                )
            )
        return EntityGraphSize(entities=len(entities), facts=len(graph.facts))

    async def _embedded(
        self,
        records: Sequence[_Record],
        *,
        dimensions: int,
        progress: ProgressListener,
        stop_requested: asyncio.Event | None,
    ) -> list[CompactVector[float]]:
        vectors: list[CompactVector[float]] = []
        for batch in batched(records, TEXTS_PER_BATCH):
            progress(
                ProgressUpdate(
                    step=ENTITY_GRAPH_STEP_EMBEDDING, done=len(vectors), total=len(records)
                )
            )
            raise_if_stop_requested(stop_requested)
            embedded = await self._embedding_model.embed(
                EmbeddingRequest(
                    texts=tuple(record.text for record in batch), input_type="document"
                )
            )
            # An index can hold shorter vectors than the model writes.
            vectors.extend(array("f", shortened(vector, dimensions)) for vector in embedded.vectors)
        return vectors

    async def _replace_graph(
        self,
        request: EntityGraphBuildRequest,
        graph: EntityGraph,
        fact_records: Sequence[_Record],
        fact_vectors: Sequence[CompactVector[float]],
        before_replace: Callable[[], Awaitable[None]],
    ) -> None:
        await before_replace()
        # The manifest of the facts is the version that a search caches the graph under, so the
        # graph goes first: the new version must never name the old graph.
        await self._graph_store.replace_entity_graph(
            EntityGraphWriteRequest(
                knowledge_base_id=request.knowledge_base_id,
                graph_id=request.names.graph_id,
                graph=graph,
            )
        )
        await self._replace_collection(
            request.names.facts_collection, fact_records, fact_vectors, request
        )

    async def _replace_collection(
        self,
        collection: str,
        records: Sequence[_Record],
        vectors: Sequence[CompactVector[float]],
        request: EntityGraphBuildRequest,
    ) -> None:
        await self._vector_store.delete_collection(collection)
        manifest = _collection_manifest(request)
        for start in range(0, len(records), TEXTS_PER_BATCH):
            end = start + TEXTS_PER_BATCH
            await self._vector_store.upsert(
                VectorUpsertRequest(
                    collection=collection,
                    chunks=tuple(
                        _record_chunk(record, ordinal, request.knowledge_base_id)
                        for ordinal, record in enumerate(records[start:end], start=start)
                    ),
                    vectors=tuple(tuple(vector) for vector in vectors[start:end]),
                    # The manifest goes last: it tells the store that the collection is complete.
                    manifest=manifest if end >= len(records) else None,
                )
            )
        await self._wait_until_visible(collection, len(records))

    async def _wait_until_visible(self, collection: str, record_count: int) -> None:
        """Some stores, such as Pinecone, show a new record only some seconds after its write."""
        for _ in range(VISIBILITY_CHECKS):
            described = await self._vector_store.describe_collection(collection)
            if described is not None and described.chunk_count >= record_count:
                return
            await asyncio.sleep(VISIBILITY_CHECK_INTERVAL_SECONDS)
        logger.warning("entity_graph_records_not_visible", collection=collection)

    async def _similar_entities(
        self,
        collection: str,
        entities: Sequence[str],
        vectors: Sequence[CompactVector[float]],
        *,
        progress: ProgressListener,
        stop_requested: asyncio.Event | None,
    ) -> tuple[SimilarEntities, ...]:
        score_by_pair: dict[tuple[str, str], float] = {}
        named_vectors = list(zip(entities, vectors, strict=True))
        for start in range(0, len(named_vectors), MAXIMUM_FAN_OUT_CALLS):
            progress(
                ProgressUpdate(
                    step=ENTITY_GRAPH_STEP_CONNECTING, done=start, total=len(named_vectors)
                )
            )
            raise_if_stop_requested(stop_requested)
            group = named_vectors[start : start + MAXIMUM_FAN_OUT_CALLS]
            for pairs in await fan_out(
                [partial(self._neighbors_of, collection, name, vector) for name, vector in group]
            ):
                score_by_pair.update(pairs)
        return tuple(
            SimilarEntities(first=first, second=second, score=score)
            for (first, second), score in score_by_pair.items()
        )

    async def _neighbors_of(
        self, collection: str, name: str, vector: CompactVector[float]
    ) -> dict[tuple[str, str], float]:
        matches = await self._vector_store.query(
            VectorQueryRequest(
                collection=collection,
                vector=tuple(vector),
                # The name itself is always among its own matches.
                top_k=MAXIMUM_SIMILAR_ENTITIES + 1,
            )
        )
        return {
            (min(name, match.text), max(name, match.text)): match.score
            for match in matches
            if match.text != name and match.score >= MINIMUM_SIMILARITY
        }


def _name_id(name: str) -> str:
    return sha256(name.encode()).hexdigest()


def _record_chunk(record: _Record, ordinal: int, knowledge_base_id: str) -> Chunk:
    return Chunk(
        chunk_id=record.record_id,
        knowledge_base_id=knowledge_base_id,
        concept_path=RECORD_CONCEPT_PATH,
        ordinal=ordinal,
        text=record.text,
        content_hash=record.record_id,
    )


def _collection_manifest(request: EntityGraphBuildRequest) -> CollectionManifest:
    index_manifest = request.index_manifest
    return CollectionManifest(
        embedding_model=index_manifest.embedding_model,
        embedding_provider_type=index_manifest.embedding_provider_type,
        embedding_dimensions=index_manifest.embedding_dimensions,
        index_id=request.index_id,
        chunking=index_manifest.chunking,
        options=index_manifest.options.model_copy(update={"quantization": VectorQuantization.NONE}),
        last_ingested_at=datetime.now(UTC),
        record_format_version=index_manifest.record_format_version,
    )
