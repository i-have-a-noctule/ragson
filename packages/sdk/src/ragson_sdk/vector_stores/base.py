import math
from abc import abstractmethod
from collections.abc import Mapping, Sequence
from contextlib import suppress
from itertools import batched
from typing import ClassVar, final

from ragson_sdk.chunks.building import retrieved
from ragson_sdk.chunks.schemas import Chunk, RetrievedChunk
from ragson_sdk.core.managed_client import ManagedClient
from ragson_sdk.core.ranking import ranked_by_relevance, unit_interval
from ragson_sdk.embeddings.schemas import EmbeddingVector
from ragson_sdk.ingestion.index_options import VectorQuantization
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest
from ragson_sdk.vector_stores.errors import (
    CollectionNotFoundError,
    IncompleteCollectionError,
    QuantizationUnsupportedError,
    VectorStoreOperationError,
)
from ragson_sdk.vector_stores.quantization import RescoreControl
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

# A page of 3,072-dimension vectors takes about 25 MB as Python numbers.
COPIED_CHUNKS_PER_PAGE = 256


class VectorStore(ManagedClient):
    family: ClassVar[str] = "vector_store"
    name: ClassVar[VectorStoreName]
    quantization_support: ClassVar[Mapping[VectorQuantization, RescoreControl]] = {}
    operation_error = VectorStoreOperationError

    @final
    def ensure_supports(self, quantization: VectorQuantization) -> None:
        """Makes no call, so the ingestion runs it before it deletes or pays for anything."""
        is_supported = (
            quantization is VectorQuantization.NONE or quantization in self.quantization_support
        )
        if not is_supported:
            raise QuantizationUnsupportedError(store=self.name, quantization=quantization)

    @final
    def ensure_accepts(self, chunks: Sequence[Chunk]) -> None:
        """Raises ChunkLimitExceededError for a chunk over a limit of the store.

        It makes no call, so the ingestion runs it before it deletes or pays for anything.
        """
        for chunk in chunks:
            self._ensure_accepts(chunk)

    @final
    async def upsert(self, request: VectorUpsertRequest) -> None:
        self.ensure_supports(request.quantization)
        self.ensure_accepts(request.chunks)
        span = SpanRequest(
            name=self.span_name("upsert"),
            metadata={
                "component": self.name,
                "collection": request.collection,
                "chunks": len(request.chunks),
                "writes_manifest": request.manifest is not None,
                "quantization": request.quantization,
            },
        )
        with (
            self._tracing.span(span),
            self._vendor_errors_wrapped("upsert", VectorStoreOperationError),
        ):
            await self._upsert(request)

    @final
    async def query(self, request: VectorQueryRequest) -> tuple[RetrievedChunk, ...]:
        span = SpanRequest(
            name=self.span_name("query"),
            metadata={
                "component": self.name,
                "collection": request.collection,
                "top_k": request.top_k,
                "quantization": request.quantization,
                "rescore": request.rescore,
            },
        )
        with self._tracing.span(span) as observation:
            matches = await self._matches(request)
            retrieved_chunks = ranked_by_relevance(
                retrieved(match.chunk, score=_unit_interval_similarity(match)) for match in matches
            )[: request.top_k]
            observation.update(ObservationUpdate(metadata={"retrieved": len(retrieved_chunks)}))
            return retrieved_chunks

    @final
    async def fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        is_empty_selection = request.concept_paths is not None and not request.concept_paths
        if is_empty_selection:
            return ()
        with self._vendor_errors_wrapped("fetch", VectorStoreOperationError):
            try:
                return await self._fetch(request)
            except CollectionNotFoundError:
                return ()

    @final
    async def vectors_of(self, request: ChunkVectorsRequest) -> dict[str, EmbeddingVector]:
        """The vectors of the chosen chunks by chunk id; a chunk that is gone has no entry."""
        if not request.chunk_ids:
            return {}
        with self._vendor_errors_wrapped("vectors_of", VectorStoreOperationError):
            try:
                stored_vectors = await self._vectors_of(request)
            except CollectionNotFoundError:
                return {}
        return {stored.chunk.chunk_id: stored.vector for stored in stored_vectors}

    @final
    async def delete_chunks(self, request: ChunkDeletionRequest) -> None:
        if not request.chunk_ids:
            return
        with (
            self._vendor_errors_wrapped("delete_chunks", VectorStoreOperationError),
            suppress(CollectionNotFoundError),
        ):
            await self._delete_chunks(request)

    @final
    async def delete_collection(self, collection: str) -> None:
        with (
            self._vendor_errors_wrapped("delete_collection", VectorStoreOperationError),
            suppress(CollectionNotFoundError),
        ):
            await self._delete_collection(collection)

    @final
    async def describe_collection(self, collection: str) -> VectorCollection | None:
        with self._vendor_errors_wrapped("describe_collection", VectorStoreOperationError):
            try:
                return await self._describe_collection(collection)
            except CollectionNotFoundError:
                return None

    @final
    async def read_manifest(self, collection: str) -> CollectionManifest | None:
        with self._vendor_errors_wrapped("read_manifest", VectorStoreOperationError):
            try:
                return await self._read_manifest(collection)
            except CollectionNotFoundError:
                return None

    @final
    async def list_collections(self) -> tuple[str, ...]:
        with self._vendor_errors_wrapped("list_collections", VectorStoreOperationError):
            return tuple(sorted(await self._list_collections()))

    @final
    async def copy_collection(self, request: CollectionCopyRequest) -> None:
        span = SpanRequest(
            name=self.span_name("copy_collection"),
            metadata={"component": self.name, "source": request.source, "target": request.target},
        )
        with self._tracing.span(span) as observation:
            manifest = await self.read_manifest(request.source)
            if manifest is None:
                raise CollectionNotFoundError(collection=request.source)
            chunks = await self.fetch(ChunkFetchRequest(collection=request.source))
            if request.expected_chunks is not None and request.expected_chunks != len(chunks):
                raise IncompleteCollectionError(
                    store=self.name,
                    collection=request.source,
                    expected=request.expected_chunks,
                    found=len(chunks),
                )
            await self.delete_collection(request.target)
            for page in batched(chunks, COPIED_CHUNKS_PER_PAGE):
                await self._copy_page(page, request, manifest.options.quantization)
            # The manifest comes last, so a copy that stops halfway never reads as a ready index.
            await self.upsert(
                VectorUpsertRequest(
                    collection=request.target,
                    chunks=(),
                    vectors=(),
                    manifest=_manifest_for_index(manifest, request.index_id),
                    quantization=manifest.options.quantization,
                )
            )
            observation.update(ObservationUpdate(metadata={"copied": len(chunks)}))

    async def _copy_page(
        self,
        chunks: tuple[Chunk, ...],
        request: CollectionCopyRequest,
        quantization: VectorQuantization,
    ) -> None:
        vectors = await self.vectors_of(
            ChunkVectorsRequest(
                collection=request.source, chunk_ids=tuple(chunk.chunk_id for chunk in chunks)
            )
        )
        if len(vectors) != len(chunks):
            raise IncompleteCollectionError(
                store=self.name,
                collection=request.source,
                expected=len(chunks),
                found=len(vectors),
            )
        await self.upsert(
            VectorUpsertRequest(
                collection=request.target,
                chunks=chunks,
                vectors=tuple(vectors[chunk.chunk_id] for chunk in chunks),
                quantization=quantization,
            )
        )

    @final
    async def _matches(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        with self._vendor_errors_wrapped("query", VectorStoreOperationError):
            try:
                return await self._query(request)
            except CollectionNotFoundError:
                return ()

    def _ensure_accepts(self, chunk: Chunk) -> None:
        """Override it in a store that limits the size of a chunk. Most stores do not."""
        return

    @abstractmethod
    async def _upsert(self, request: VectorUpsertRequest) -> None: ...

    @abstractmethod
    async def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]: ...

    @abstractmethod
    async def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]: ...

    @abstractmethod
    async def _vectors_of(self, request: ChunkVectorsRequest) -> tuple[StoredVector, ...]: ...

    @abstractmethod
    async def _delete_chunks(self, request: ChunkDeletionRequest) -> None: ...

    @abstractmethod
    async def _delete_collection(self, collection: str) -> None: ...

    @abstractmethod
    async def _describe_collection(self, collection: str) -> VectorCollection | None: ...

    @abstractmethod
    async def _read_manifest(self, collection: str) -> CollectionManifest | None: ...

    @abstractmethod
    async def _list_collections(self) -> Sequence[str]: ...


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
    return unit_interval(similarity)
