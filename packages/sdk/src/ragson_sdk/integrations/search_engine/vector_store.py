from abc import abstractmethod
from collections.abc import Callable, Generator, Sequence
from contextlib import contextmanager
from typing import override

from pydantic import JsonValue, TypeAdapter

from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.embeddings.schemas import EmbeddingVector
from ragson_sdk.integrations.search_engine.documents import (
    CHUNK_FIELD,
    STORED_CHUNK_PROPERTIES,
    VECTOR_FIELD,
    VECTOR_INDEX_PREFIX,
    chunk_from_hit,
    filter_clauses,
    stored_fields_of,
)
from ragson_sdk.integrations.search_engine.errors import SearchIndexNotFoundError
from ragson_sdk.integrations.search_engine.gateway import SearchEngineGateway
from ragson_sdk.integrations.search_engine.schemas import SearchDocument
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.catalog import (
    CATALOG_MANIFEST_FIELD,
    manifest_from_json,
    stable_point_id,
)
from ragson_sdk.vector_stores.errors import (
    CollectionNotFoundError,
    VectorStoreOperationError,
    VectorStoreWriteError,
)
from ragson_sdk.vector_stores.records import CONCEPT_PATH_FIELD, current_timestamp
from ragson_sdk.vector_stores.schemas import (
    ChunkDeletionRequest,
    ChunkFetchRequest,
    ChunkVectorsRequest,
    CollectionManifest,
    StoredVector,
    VectorCollection,
    VectorMatch,
    VectorQueryRequest,
    VectorUpsertRequest,
)

# HNSW with no quantization and one graph size on both engines, so a comparison shows the engine.
HNSW_LINKS = 16
HNSW_CONSTRUCTION_WIDTH = 100
MINIMUM_SEARCH_WIDTH = 128

vector_adapter = TypeAdapter(EmbeddingVector)


def index_name_of(collection: str) -> str:
    return f"{VECTOR_INDEX_PREFIX}{collection}"


def search_width(top_k: int) -> int:
    return max(MINIMUM_SEARCH_WIDTH, top_k)


def _cosine_similarity(score: float) -> float:
    """Both engines report (1 + cosine) / 2, because they accept no negative score."""
    return 2 * score - 1


@contextmanager
def _existing_collection(collection: str) -> Generator[None, None, None]:
    try:
        yield
    except SearchIndexNotFoundError as error:
        raise CollectionNotFoundError(collection=collection) from error


class SearchEngineVectorStore(VectorStore):
    def __init__(
        self, *, connect: Callable[[], SearchEngineGateway], tracing: TracingRuntime | None = None
    ) -> None:
        super().__init__(tracing=tracing)
        try:
            self._gateway = connect()
        except (*self.vendor_errors, ValueError) as error:
            raise VectorStoreOperationError(
                client=type(self).__name__, operation="connect", cause=str(error)
            ) from error

    @abstractmethod
    def _index_settings(self) -> JsonObject: ...

    @abstractmethod
    def _vector_mapping(self, dimensions: int) -> JsonObject: ...

    @abstractmethod
    def _nearest_body(self, request: VectorQueryRequest, filters: list[JsonValue]) -> JsonObject:
        """The search body of the `top_k` nearest vectors that pass every filter."""

    @abstractmethod
    def _stored_vector_source(self) -> JsonValue:
        """The `_source` option that returns the chunk and its vector."""

    @override
    def _ping(self) -> bool:
        return self._gateway.ping()

    @override
    def _server_version(self) -> str | None:
        return self._gateway.version()

    @override
    def _close(self) -> None:
        self._gateway.close()

    @override
    def _upsert(self, request: VectorUpsertRequest) -> None:
        index = index_name_of(request.collection)
        dimensions = request.collection_dimensions
        if dimensions is None:
            return
        if self._gateway.metadata_of(index) is None:
            self._gateway.create_index(
                index,
                settings=self._index_settings(),
                mappings={
                    "dynamic": False,
                    "properties": {
                        **STORED_CHUNK_PROPERTIES,
                        VECTOR_FIELD: self._vector_mapping(dimensions),
                    },
                },
            )
        if request.chunks:
            self._write_chunks(index, request)
        if request.manifest is not None:
            self._gateway.write_metadata(
                index, {CATALOG_MANIFEST_FIELD: request.manifest.model_dump_json()}
            )

    @override
    def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        filters = filter_clauses(request.concept_filter, now=current_timestamp())
        body: JsonObject = {
            **self._nearest_body(request, filters),
            "size": request.top_k,
            "_source": [CHUNK_FIELD],
        }
        with _existing_collection(request.collection):
            hits = self._gateway.search(index_name_of(request.collection), body)
        return tuple(
            VectorMatch(chunk=chunk_from_hit(hit), cosine_similarity=_cosine_similarity(hit.score))
            for hit in hits
        )

    @override
    def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        query: JsonObject = (
            {"match_all": {}}
            if request.concept_paths is None
            else {"terms": {CONCEPT_PATH_FIELD: list(request.concept_paths)}}
        )
        body: JsonObject = {"query": query, "_source": [CHUNK_FIELD]}
        with _existing_collection(request.collection):
            return tuple(
                chunk_from_hit(hit)
                for hit in self._gateway.scan(index_name_of(request.collection), body)
            )

    @override
    def _fetch_vectors(self, collection: str) -> tuple[StoredVector, ...]:
        return self._vectors_where(collection, {"match_all": {}})

    @override
    def _vectors_of(self, request: ChunkVectorsRequest) -> tuple[StoredVector, ...]:
        return self._vectors_where(
            request.collection,
            {"ids": {"values": [stable_point_id(chunk_id) for chunk_id in request.chunk_ids]}},
        )

    def _vectors_where(self, collection: str, query: JsonObject) -> tuple[StoredVector, ...]:
        body: JsonObject = {"query": query, "_source": self._stored_vector_source()}
        with _existing_collection(collection):
            return tuple(
                StoredVector(
                    chunk=chunk_from_hit(hit),
                    vector=vector_adapter.validate_python(hit.source[VECTOR_FIELD]),
                )
                for hit in self._gateway.scan(index_name_of(collection), body)
            )

    @override
    def _delete_chunks(self, request: ChunkDeletionRequest) -> None:
        index = index_name_of(request.collection)
        with _existing_collection(request.collection):
            failures = self._gateway.delete(
                index, [stable_point_id(chunk_id) for chunk_id in request.chunk_ids]
            )
            self._gateway.refresh(index)
        self._raise_on_failures("delete_chunks", failures)

    @override
    def _delete_collection(self, collection: str) -> None:
        self._gateway.delete_index(index_name_of(collection))

    @override
    def _describe_collection(self, collection: str) -> VectorCollection | None:
        manifest = self._read_manifest(collection)
        with _existing_collection(collection):
            chunk_count = self._gateway.count(index_name_of(collection))
        return VectorCollection(name=collection, chunk_count=chunk_count, manifest=manifest)

    @override
    def _read_manifest(self, collection: str) -> CollectionManifest | None:
        metadata = self._gateway.metadata_of(index_name_of(collection))
        if metadata is None:
            raise CollectionNotFoundError(collection=collection)
        return manifest_from_json(collection, metadata.get(CATALOG_MANIFEST_FIELD))

    @override
    def _list_collections(self) -> Sequence[str]:
        return [
            index.removeprefix(VECTOR_INDEX_PREFIX)
            for index in self._gateway.index_names(f"{VECTOR_INDEX_PREFIX}*")
        ]

    def _write_chunks(self, index: str, request: VectorUpsertRequest) -> None:
        failures = self._gateway.write(
            index,
            [
                SearchDocument(
                    document_id=stable_point_id(chunk.chunk_id),
                    source={**stored_fields_of(chunk), VECTOR_FIELD: list(vector)},
                )
                for chunk, vector in zip(request.chunks, request.vectors, strict=True)
            ],
        )
        self._gateway.refresh(index)
        self._raise_on_failures("upsert", failures)

    def _raise_on_failures(self, operation: str, failures: tuple[str, ...]) -> None:
        if failures:
            raise VectorStoreWriteError(
                client=type(self).__name__,
                operation=operation,
                cause=f"rejected {len(failures)} chunks: {failures[0]}",
            )
