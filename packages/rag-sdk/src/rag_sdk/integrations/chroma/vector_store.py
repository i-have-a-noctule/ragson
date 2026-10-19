from collections.abc import Mapping, Sequence

import chromadb
import httpx
from chromadb import Collection
from chromadb.api.collection_configuration import (
    CreateCollectionConfiguration,
    CreateHNSWConfiguration,
)
from chromadb.api.types import (
    GetResult,
    IncludeMetadataDocuments,
    IncludeMetadataDocumentsDistances,
)
from chromadb.errors import ChromaError, NotFoundError
from typing_extensions import override

from rag_sdk.chunks.schemas import Chunk
from rag_sdk.tracing.base import TracingRuntime
from rag_sdk.vector_stores.base import VectorStore
from rag_sdk.vector_stores.catalog import manifest_from_json
from rag_sdk.vector_stores.errors import CollectionNotFoundError, VectorStoreOperationError
from rag_sdk.vector_stores.records import (
    CONCEPT_PATH_FIELD,
    RecordFieldValue,
    StoredChunkRecord,
    chunk_from_record,
    chunk_to_record,
)
from rag_sdk.vector_stores.schemas import (
    ChunkDeletionRequest,
    ChunkFetchRequest,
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
        chroma_collection.upsert(
            ids=[record.chunk_id for record in records],
            embeddings=[list(vector) for vector in request.vectors],
            documents=[record.text for record in records],
            metadatas=[record.fields for record in records],
        )

    @override
    def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        query_payload = self._existing_collection(request.collection).query(
            query_embeddings=[list(request.vector)],
            n_results=request.top_k,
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
    def _list_collections(self) -> Sequence[str]:
        return [chroma_collection.name for chroma_collection in self._client.list_collections()]

    def _existing_collection(self, collection: str) -> Collection:
        try:
            return self._client.get_collection(name=collection)
        except NotFoundError as error:
            raise CollectionNotFoundError(collection=collection) from error
