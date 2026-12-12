from collections.abc import Mapping, Sequence
from typing import Literal, override

import chromadb
import httpx
from chromadb import Collection
from chromadb.api.collection_configuration import (
    CreateCollectionConfiguration,
    CreateHNSWConfiguration,
)
from chromadb.api.types import (
    GetResult,
    Include,
    IncludeMetadataDocuments,
    IncludeMetadataDocumentsDistances,
    Where,
)
from chromadb.errors import ChromaError, NotFoundError

from ragson_sdk.chunks.schemas import Chunk, ConceptFilter
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.catalog import manifest_from_json
from ragson_sdk.vector_stores.errors import CollectionNotFoundError, VectorStoreOperationError
from ragson_sdk.vector_stores.records import (
    CONCEPT_PATH_FIELD,
    CONCEPT_TYPE_FIELD,
    ROOT_FOLDER_FIELD,
    STALE_AFTER_TIMESTAMP_FIELD,
    STATUS_FIELD,
    TRUST_TIER_FIELD,
    RecordFieldValue,
    StoredChunkRecord,
    chunk_from_record,
    chunk_to_record,
    current_timestamp,
)
from ragson_sdk.vector_stores.schemas import (
    ChunkDeletionRequest,
    ChunkFetchRequest,
    ChunkVectorsRequest,
    CollectionManifest,
    StoredVector,
    VectorCollection,
    VectorMatch,
    VectorQueryRequest,
    VectorStoreName,
    VectorUpsertRequest,
)

MANIFEST_METADATA_KEY = "rag_manifest"
COSINE_COLLECTION_CONFIGURATION = CreateCollectionConfiguration(
    hnsw=CreateHNSWConfiguration(space="cosine")
)
# Chroma servers before 1.5 reject list metadata, so each tag is its own boolean key.
TAG_FLAG_PREFIX = "tag:"
INCLUDE_METADATA: Include = ["metadatas"]
INCLUDE_STORED_VECTORS: Include = ["documents", "metadatas", "embeddings"]


def _tag_flag(tag: str) -> str:
    return f"{TAG_FLAG_PREFIX}{tag}"


def _tag_flags(
    tags: tuple[str, ...], stored_metadata: Mapping[str, object] | None
) -> dict[str, bool | None]:
    # Upsert merges metadata, so tags dropped since the last write must be cleared with None.
    current_flags = {_tag_flag(tag) for tag in tags}
    dropped_flags = {
        field_name: None
        for field_name in stored_metadata or {}
        if field_name.startswith(TAG_FLAG_PREFIX) and field_name not in current_flags
    }
    return {**dropped_flags, **dict.fromkeys(current_flags, True)}


# Chroma rejects "$and" / "$or" with fewer than two operands.
def _combined(operator: Literal["$and", "$or"], conditions: list[Where]) -> Where:
    return conditions[0] if len(conditions) == 1 else {operator: conditions}


def _concept_where(concept_filter: ConceptFilter) -> Where:
    conditions: list[Where] = []
    if concept_filter.concept_types:
        conditions.append({CONCEPT_TYPE_FIELD: {"$in": list(concept_filter.concept_types)}})
    if concept_filter.statuses:
        conditions.append({STATUS_FIELD: {"$in": list(concept_filter.statuses)}})
    if concept_filter.trust_tiers:
        conditions.append({TRUST_TIER_FIELD: {"$in": list(concept_filter.trust_tiers)}})
    if concept_filter.root_folders:
        conditions.append({ROOT_FOLDER_FIELD: {"$in": list(concept_filter.root_folders)}})
    if concept_filter.tags:
        conditions.append(_combined("$or", [{_tag_flag(tag): True} for tag in concept_filter.tags]))
    if concept_filter.exclude_stale:
        conditions.append({STALE_AFTER_TIMESTAMP_FIELD: {"$gt": current_timestamp()}})
    return _combined("$and", conditions)


def _record_fields(metadata: Mapping[str, object] | None) -> dict[str, RecordFieldValue]:
    return {
        field_name: field_value
        for field_name, field_value in (metadata or {}).items()
        if isinstance(field_value, str | int | float | bool)
    }


def _chunk(chunk_id: str, document: str | None, metadata: Mapping[str, object] | None) -> Chunk:
    return chunk_from_record(
        StoredChunkRecord(chunk_id=chunk_id, text=document or "", fields=_record_fields(metadata))
    )


def _stored_chunks(stored_payload: GetResult) -> tuple[Chunk, ...]:
    return tuple(
        _chunk(chunk_id, document, metadata)
        for chunk_id, document, metadata in zip(
            stored_payload["ids"],
            stored_payload["documents"] or [],
            stored_payload["metadatas"] or [],
            strict=True,
        )
    )


def _stored_vectors(stored_payload: GetResult) -> tuple[StoredVector, ...]:
    embeddings = stored_payload["embeddings"]
    if embeddings is None:
        return ()
    return tuple(
        StoredVector(
            chunk=_chunk(chunk_id, document, metadata),
            vector=tuple(float(component) for component in embedding),
        )
        for chunk_id, document, metadata, embedding in zip(
            stored_payload["ids"],
            stored_payload["documents"] or [],
            stored_payload["metadatas"] or [],
            embeddings,
            strict=True,
        )
    )


class ChromaVectorStore(VectorStore):
    name = VectorStoreName.CHROMA
    vendor_errors = (ChromaError, httpx.HTTPError, ValueError)

    def __init__(self, *, host: str, port: int, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        try:
            self._client = chromadb.HttpClient(host=host, port=port)
        except self.vendor_errors as error:
            raise VectorStoreOperationError(
                client=type(self).__name__, operation="connect", cause=str(error)
            ) from error

    @override
    def _ping(self) -> bool:
        return bool(self._client.heartbeat())

    @override
    def _server_version(self) -> str | None:
        return self._client.get_version()

    @override
    def _close(self) -> None:
        return None

    @override
    def _upsert(self, request: VectorUpsertRequest) -> None:
        manifest_metadata = (
            {MANIFEST_METADATA_KEY: request.manifest.model_dump_json()}
            if request.manifest is not None
            else None
        )
        chroma_collection = self._client.get_or_create_collection(
            name=request.collection,
            configuration=COSINE_COLLECTION_CONFIGURATION,
            metadata=manifest_metadata,
        )
        if manifest_metadata is not None:
            chroma_collection.modify(metadata=manifest_metadata)
        if not request.chunks:
            return
        records = [chunk_to_record(chunk) for chunk in request.chunks]
        chunk_ids = [record.chunk_id for record in records]
        stored_payload = chroma_collection.get(ids=chunk_ids, include=INCLUDE_METADATA)
        stored_metadata_by_id = dict(
            zip(stored_payload["ids"], stored_payload["metadatas"] or [], strict=True)
        )
        chroma_collection.upsert(
            ids=chunk_ids,
            embeddings=[list(vector) for vector in request.vectors],
            documents=[record.text for record in records],
            metadatas=[
                {
                    **record.fields,
                    **_tag_flags(chunk.concept.tags, stored_metadata_by_id.get(record.chunk_id)),
                }
                for chunk, record in zip(request.chunks, records, strict=True)
            ],
        )

    @override
    def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        query_payload = self._existing_collection(request.collection).query(
            query_embeddings=[list(request.vector)],
            n_results=request.top_k,
            where=_concept_where(request.concept_filter) if request.concept_filter else None,
            include=IncludeMetadataDocumentsDistances,
        )
        if not query_payload["ids"]:
            return ()
        return tuple(
            VectorMatch(
                chunk=_chunk(chunk_id, document, metadata), cosine_similarity=1.0 - distance
            )
            for chunk_id, document, metadata, distance in zip(
                query_payload["ids"][0],
                (query_payload["documents"] or [[]])[0],
                (query_payload["metadatas"] or [[]])[0],
                (query_payload["distances"] or [[]])[0],
                strict=True,
            )
        )

    @override
    def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        chroma_collection = self._existing_collection(request.collection)
        if request.concept_paths is None:
            return _stored_chunks(chroma_collection.get(include=IncludeMetadataDocuments))
        return _stored_chunks(
            chroma_collection.get(
                where={CONCEPT_PATH_FIELD: {"$in": list(request.concept_paths)}},
                include=IncludeMetadataDocuments,
            )
        )

    @override
    def _fetch_vectors(self, collection: str) -> tuple[StoredVector, ...]:
        return _stored_vectors(
            self._existing_collection(collection).get(include=INCLUDE_STORED_VECTORS)
        )

    @override
    def _vectors_of(self, request: ChunkVectorsRequest) -> tuple[StoredVector, ...]:
        return _stored_vectors(
            self._existing_collection(request.collection).get(
                ids=list(request.chunk_ids), include=INCLUDE_STORED_VECTORS
            )
        )

    @override
    def _delete_chunks(self, request: ChunkDeletionRequest) -> None:
        self._existing_collection(request.collection).delete(ids=list(request.chunk_ids))

    @override
    def _delete_collection(self, collection: str) -> None:
        try:
            self._client.delete_collection(name=collection)
        except NotFoundError as error:
            raise CollectionNotFoundError(collection=collection) from error

    @override
    def _describe_collection(self, collection: str) -> VectorCollection | None:
        chroma_collection = self._existing_collection(collection)
        collection_metadata = chroma_collection.metadata or {}
        return VectorCollection(
            name=collection,
            chunk_count=chroma_collection.count(),
            manifest=manifest_from_json(collection, collection_metadata.get(MANIFEST_METADATA_KEY)),
        )

    @override
    def _read_manifest(self, collection: str) -> CollectionManifest | None:
        collection_metadata = self._existing_collection(collection).metadata or {}
        return manifest_from_json(collection, collection_metadata.get(MANIFEST_METADATA_KEY))

    @override
    def _list_collections(self) -> Sequence[str]:
        return [chroma_collection.name for chroma_collection in self._client.list_collections()]

    def _existing_collection(self, collection: str) -> Collection:
        try:
            return self._client.get_collection(name=collection)
        except NotFoundError as error:
            raise CollectionNotFoundError(collection=collection) from error
