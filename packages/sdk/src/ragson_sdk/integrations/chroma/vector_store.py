# pyright: reportMissingTypeStubs=false
from collections.abc import Mapping, Sequence
from typing import Literal, override

import chromadb
import httpx
from chromadb.api import AsyncClientAPI
from chromadb.api.collection_configuration import (
    CreateCollectionConfiguration,
    CreateHNSWConfiguration,
)
from chromadb.api.models.AsyncCollection import AsyncCollection
from chromadb.api.types import (
    GetResult,
    Include,
    IncludeMetadataDocuments,
    IncludeMetadataDocumentsDistances,
    Where,
)
from chromadb.errors import ChromaError, NotFoundError

from ragson_sdk.chunks.schemas import Chunk, ConceptFilter
from ragson_sdk.core.batching import batched
from ragson_sdk.embeddings.schemas import EmbeddingVector
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.catalog import manifest_from_json
from ragson_sdk.vector_stores.errors import CollectionNotFoundError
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
RECORDS_PER_CALL = 256


def _tag_flag(tag: str) -> str:
    return f"{TAG_FLAG_PREFIX}{tag}"


def _chunk_metadata(
    chunk: Chunk, record: StoredChunkRecord, stored_metadata: Mapping[str, object] | None
) -> dict[str, RecordFieldValue | None]:
    # Upsert merges metadata, so each field the chunk lost is cleared with None.
    dropped_fields = dict.fromkeys(stored_metadata or {})
    tag_flags = dict.fromkeys((_tag_flag(tag) for tag in chunk.concept.tags), True)
    return {**dropped_fields, **record.fields, **tag_flags}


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


async def _upsert_chunks(
    chroma_collection: AsyncCollection, batch: Sequence[tuple[Chunk, EmbeddingVector]]
) -> None:
    records = [chunk_to_record(chunk) for chunk, _ in batch]
    chunk_ids = [record.chunk_id for record in records]
    stored_payload = await chroma_collection.get(ids=chunk_ids, include=INCLUDE_METADATA)
    stored_metadata_by_id = dict(
        zip(stored_payload["ids"], stored_payload["metadatas"] or [], strict=True)
    )
    await chroma_collection.upsert(
        ids=chunk_ids,
        embeddings=[list(vector) for _, vector in batch],
        documents=[record.text for record in records],
        metadatas=[
            _chunk_metadata(chunk, record, stored_metadata_by_id.get(record.chunk_id))
            for (chunk, _), record in zip(batch, records, strict=True)
        ],
    )


class ChromaVectorStore(VectorStore):
    name = VectorStoreName.CHROMA
    vendor_errors = (ChromaError, httpx.HTTPError, ValueError)
    _client: AsyncClientAPI

    def __init__(self, *, host: str, port: int, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._host = host
        self._port = port

    @override
    async def _connect(self) -> None:
        self._client = await chromadb.AsyncHttpClient(host=self._host, port=self._port)

    @override
    async def _ping(self) -> bool:
        return bool(await self._client.heartbeat())

    @override
    async def _server_version(self) -> str | None:
        return await self._client.get_version()

    @override
    async def _close(self) -> None:
        # The vendor keeps one HTTP client per event loop for every Chroma connection.
        return None

    @override
    async def _upsert(self, request: VectorUpsertRequest) -> None:
        manifest_metadata = (
            {MANIFEST_METADATA_KEY: request.manifest.model_dump_json()}
            if request.manifest is not None
            else None
        )
        chroma_collection = await self._client.get_or_create_collection(
            name=request.collection,
            configuration=COSINE_COLLECTION_CONFIGURATION,
            metadata=manifest_metadata,
        )
        if manifest_metadata is not None:
            await chroma_collection.modify(metadata=manifest_metadata)
        if not request.chunks:
            return
        for batch in batched(
            tuple(zip(request.chunks, request.vectors, strict=True)), RECORDS_PER_CALL
        ):
            await _upsert_chunks(chroma_collection, batch)

    @override
    async def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        chroma_collection = await self._existing_collection(request.collection)
        query_payload = await chroma_collection.query(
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
    async def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        chroma_collection = await self._existing_collection(request.collection)
        if request.concept_paths is None:
            return _stored_chunks(await chroma_collection.get(include=IncludeMetadataDocuments))
        return _stored_chunks(
            await chroma_collection.get(
                where={CONCEPT_PATH_FIELD: {"$in": list(request.concept_paths)}},
                include=IncludeMetadataDocuments,
            )
        )

    @override
    async def _fetch_vectors(self, collection: str) -> tuple[StoredVector, ...]:
        chroma_collection = await self._existing_collection(collection)
        stored_vectors: list[StoredVector] = []
        # The client parses each response on the event loop, so one page holds few vectors.
        for offset in range(0, await chroma_collection.count(), RECORDS_PER_CALL):
            page = await chroma_collection.get(
                limit=RECORDS_PER_CALL, offset=offset, include=INCLUDE_STORED_VECTORS
            )
            stored_vectors.extend(_stored_vectors(page))
        return tuple(stored_vectors)

    @override
    async def _vectors_of(self, request: ChunkVectorsRequest) -> tuple[StoredVector, ...]:
        chroma_collection = await self._existing_collection(request.collection)
        return _stored_vectors(
            await chroma_collection.get(ids=list(request.chunk_ids), include=INCLUDE_STORED_VECTORS)
        )

    @override
    async def _delete_chunks(self, request: ChunkDeletionRequest) -> None:
        chroma_collection = await self._existing_collection(request.collection)
        await chroma_collection.delete(ids=list(request.chunk_ids))

    @override
    async def _delete_collection(self, collection: str) -> None:
        try:
            await self._client.delete_collection(name=collection)
        except NotFoundError as error:
            raise CollectionNotFoundError(collection=collection) from error

    @override
    async def _describe_collection(self, collection: str) -> VectorCollection | None:
        chroma_collection = await self._existing_collection(collection)
        collection_metadata = chroma_collection.metadata or {}
        return VectorCollection(
            name=collection,
            chunk_count=await chroma_collection.count(),
            manifest=manifest_from_json(collection, collection_metadata.get(MANIFEST_METADATA_KEY)),
        )

    @override
    async def _read_manifest(self, collection: str) -> CollectionManifest | None:
        chroma_collection = await self._existing_collection(collection)
        collection_metadata = chroma_collection.metadata or {}
        return manifest_from_json(collection, collection_metadata.get(MANIFEST_METADATA_KEY))

    @override
    async def _list_collections(self) -> Sequence[str]:
        return [
            chroma_collection.name for chroma_collection in await self._client.list_collections()
        ]

    async def _existing_collection(self, collection: str) -> AsyncCollection:
        try:
            return await self._client.get_collection(name=collection)
        except NotFoundError as error:
            raise CollectionNotFoundError(collection=collection) from error
