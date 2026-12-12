import math
from abc import abstractmethod
from collections.abc import Sequence
from contextlib import suppress
from typing import ClassVar, final

from ragson_sdk.chunks.building import retrieved
from ragson_sdk.chunks.schemas import Chunk, RetrievedChunk
from ragson_sdk.core.managed_client import ManagedClient
from ragson_sdk.core.ranking import ranked_by_relevance
from ragson_sdk.embeddings.schemas import EmbeddingVector
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest
from ragson_sdk.vector_stores.errors import CollectionNotFoundError, VectorStoreOperationError
from ragson_sdk.vector_stores.schemas import (
    ChunkDeletionRequest,
    ChunkFetchRequest,
    ChunkVectorsRequest,
    CollectionCopyRequest,
    CollectionManifest,
    StoredVector,
    VectorCollection,
    VectorMatch,
    VectorQueryRequest,
    VectorStoreName,
    VectorUpsertRequest,
)

COSINE_SIMILARITY_SHIFT = 1.0
COSINE_SIMILARITY_RANGE = 2.0
MINIMUM_COSINE_SIMILARITY = -1.0
MAXIMUM_COSINE_SIMILARITY = 1.0


class VectorStore(ManagedClient):
    family: ClassVar[str] = "vector_store"
    name: ClassVar[VectorStoreName]

    @final
    def ensure_accepts(self, chunks: Sequence[Chunk]) -> None:
        """Raises ChunkLimitExceededError for a chunk over a limit of the store.

        It makes no call, so the ingestion runs it before it deletes or pays for anything.
        """
        for chunk in chunks:
            self._ensure_accepts(chunk)

    @final
    def upsert(self, request: VectorUpsertRequest) -> None:
        self.ensure_accepts(request.chunks)
        span = SpanRequest(
            name=self.span_name("upsert"),
            metadata={
                "component": self.name,
                "collection": request.collection,
                "chunks": len(request.chunks),
                "writes_manifest": request.manifest is not None,
            },
        )
        with (
            self._tracing.span(span),
            self._vendor_errors_wrapped("upsert", VectorStoreOperationError),
        ):
            self._upsert(request)

    @final
    def query(self, request: VectorQueryRequest) -> tuple[RetrievedChunk, ...]:
        span = SpanRequest(
            name=self.span_name("query"),
            metadata={
                "component": self.name,
                "collection": request.collection,
                "top_k": request.top_k,
            },
        )
        with self._tracing.span(span) as observation:
            matches = self._matches(request)
            retrieved_chunks = ranked_by_relevance(
                retrieved(match.chunk, score=_unit_interval_similarity(match)) for match in matches
            )[: request.top_k]
            observation.update(ObservationUpdate(metadata={"retrieved": len(retrieved_chunks)}))
            return retrieved_chunks

    @final
    def fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        is_empty_selection = request.concept_paths is not None and not request.concept_paths
        if is_empty_selection:
            return ()
        with self._vendor_errors_wrapped("fetch", VectorStoreOperationError):
            try:
                return self._fetch(request)
            except CollectionNotFoundError:
                return ()

    @final
    def vectors_of(self, request: ChunkVectorsRequest) -> dict[str, EmbeddingVector]:
        """The vectors of the chosen chunks by chunk id; a chunk that is gone has no entry."""
        if not request.chunk_ids:
            return {}
        with self._vendor_errors_wrapped("vectors_of", VectorStoreOperationError):
            try:
                stored_vectors = self._vectors_of(request)
            except CollectionNotFoundError:
                return {}
        return {stored.chunk.chunk_id: stored.vector for stored in stored_vectors}

    @final
    def delete_chunks(self, request: ChunkDeletionRequest) -> None:
        if not request.chunk_ids:
            return
        with (
            self._vendor_errors_wrapped("delete_chunks", VectorStoreOperationError),
            suppress(CollectionNotFoundError),
        ):
            self._delete_chunks(request)

    @final
    def delete_collection(self, collection: str) -> None:
        with (
            self._vendor_errors_wrapped("delete_collection", VectorStoreOperationError),
            suppress(CollectionNotFoundError),
        ):
            self._delete_collection(collection)

    @final
    def describe_collection(self, collection: str) -> VectorCollection | None:
        with self._vendor_errors_wrapped("describe_collection", VectorStoreOperationError):
            try:
                return self._describe_collection(collection)
            except CollectionNotFoundError:
                return None

    @final
    def read_manifest(self, collection: str) -> CollectionManifest | None:
        with self._vendor_errors_wrapped("read_manifest", VectorStoreOperationError):
            try:
                return self._read_manifest(collection)
            except CollectionNotFoundError:
                return None

    @final
    def list_collections(self) -> tuple[str, ...]:
        with self._vendor_errors_wrapped("list_collections", VectorStoreOperationError):
            return tuple(sorted(self._list_collections()))

    @final
    def copy_collection(self, request: CollectionCopyRequest) -> None:
        span = SpanRequest(
            name=self.span_name("copy_collection"),
            metadata={"component": self.name, "source": request.source, "target": request.target},
        )
        with self._tracing.span(span) as observation:
            manifest = self.read_manifest(request.source)
            if manifest is None:
                raise CollectionNotFoundError(collection=request.source)
            stored_vectors = self._stored_vectors(request.source)
            self.delete_collection(request.target)
            self.upsert(
                VectorUpsertRequest(
                    collection=request.target,
                    chunks=tuple(stored.chunk for stored in stored_vectors),
                    vectors=tuple(stored.vector for stored in stored_vectors),
                    manifest=_manifest_for_index(manifest, request.index_id),
                )
            )
            observation.update(ObservationUpdate(metadata={"copied": len(stored_vectors)}))

    @final
    def _stored_vectors(self, collection: str) -> tuple[StoredVector, ...]:
        with self._vendor_errors_wrapped("copy_collection", VectorStoreOperationError):
            try:
                return self._fetch_vectors(collection)
            except CollectionNotFoundError:
                return ()

    @final
    def _matches(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        with self._vendor_errors_wrapped("query", VectorStoreOperationError):
            try:
                return self._query(request)
            except CollectionNotFoundError:
                return ()

    def _ensure_accepts(self, chunk: Chunk) -> None:
        """Override it in a store that limits the size of a chunk. Most stores do not."""
        return

    @abstractmethod
    def _upsert(self, request: VectorUpsertRequest) -> None: ...

    @abstractmethod
    def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]: ...

    @abstractmethod
    def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]: ...

    @abstractmethod
    def _fetch_vectors(self, collection: str) -> tuple[StoredVector, ...]: ...

    @abstractmethod
    def _vectors_of(self, request: ChunkVectorsRequest) -> tuple[StoredVector, ...]: ...

    @abstractmethod
    def _delete_chunks(self, request: ChunkDeletionRequest) -> None: ...

    @abstractmethod
    def _delete_collection(self, collection: str) -> None: ...

    @abstractmethod
    def _describe_collection(self, collection: str) -> VectorCollection | None: ...

    @abstractmethod
    def _read_manifest(self, collection: str) -> CollectionManifest | None: ...

    @abstractmethod
    def _list_collections(self) -> Sequence[str]: ...


def _manifest_for_index(manifest: CollectionManifest, index_id: str) -> CollectionManifest:
    last_report = manifest.last_report
    return manifest.model_copy(
        update={
            "index_id": index_id,
            "last_report": last_report.model_copy(update={"index_id": index_id})
            if last_report
            else None,
        }
    )


def _unit_interval_similarity(match: VectorMatch) -> float:
    similarity = match.cosine_similarity
    if math.isnan(similarity):
        return 0.0
    clamped_similarity = min(MAXIMUM_COSINE_SIMILARITY, max(MINIMUM_COSINE_SIMILARITY, similarity))
    return (COSINE_SIMILARITY_SHIFT + clamped_similarity) / COSINE_SIMILARITY_RANGE
