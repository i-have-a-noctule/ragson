from abc import abstractmethod
from collections.abc import Sequence
from contextlib import suppress
from typing import ClassVar, final

from ragson_sdk.chunks.building import retrieved
from ragson_sdk.chunks.schemas import Chunk, RetrievedChunk
from ragson_sdk.core.managed_client import ManagedClient
from ragson_sdk.core.ranking import ranked_by_relevance
from ragson_sdk.lexical_stores.errors import (
    LexicalCollectionNotFoundError,
    LexicalStoreOperationError,
)
from ragson_sdk.lexical_stores.schemas import (
    LexicalCollection,
    LexicalCopyRequest,
    LexicalDeletionRequest,
    LexicalMatch,
    LexicalSearchRequest,
    LexicalStoreName,
    LexicalUpsertRequest,
)
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest


class LexicalStore(ManagedClient):
    family: ClassVar[str] = "lexical_store"
    name: ClassVar[LexicalStoreName]

    @final
    def upsert(self, request: LexicalUpsertRequest) -> None:
        is_empty_write = not request.chunks and request.manifest is None
        if is_empty_write:
            return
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
            self._vendor_errors_wrapped("upsert", LexicalStoreOperationError),
        ):
            self._upsert(request)

    @final
    def search(self, request: LexicalSearchRequest) -> tuple[RetrievedChunk, ...]:
        span = SpanRequest(
            name=self.span_name("search"),
            metadata={
                "component": self.name,
                "collection": request.collection,
                "top_k": request.top_k,
            },
        )
        with self._tracing.span(span) as observation:
            matches = [match for match in self._matches(request) if match.relevance > 0]
            top_relevance = max((match.relevance for match in matches), default=0.0)
            retrieved_chunks = ranked_by_relevance(
                retrieved(match.chunk, score=match.relevance / top_relevance) for match in matches
            )[: request.top_k]
            observation.update(ObservationUpdate(metadata={"retrieved": len(retrieved_chunks)}))
            return retrieved_chunks

    @final
    def delete_chunks(self, request: LexicalDeletionRequest) -> None:
        if not request.chunk_ids:
            return
        with (
            self._vendor_errors_wrapped("delete_chunks", LexicalStoreOperationError),
            suppress(LexicalCollectionNotFoundError),
        ):
            self._delete_chunks(request)

    @final
    def clear_manifest(self, collection: str) -> None:
        with (
            self._vendor_errors_wrapped("clear_manifest", LexicalStoreOperationError),
            suppress(LexicalCollectionNotFoundError),
        ):
            self._clear_manifest(collection)

    @final
    def delete_collection(self, collection: str) -> None:
        with (
            self._vendor_errors_wrapped("delete_collection", LexicalStoreOperationError),
            suppress(LexicalCollectionNotFoundError),
        ):
            self._delete_collection(collection)

    @final
    def describe_collection(self, collection: str) -> LexicalCollection | None:
        with self._vendor_errors_wrapped("describe_collection", LexicalStoreOperationError):
            try:
                return self._describe_collection(collection)
            except LexicalCollectionNotFoundError:
                return None

    @final
    def list_collections(self) -> tuple[str, ...]:
        with self._vendor_errors_wrapped("list_collections", LexicalStoreOperationError):
            return tuple(sorted(self._list_collections()))

    @final
    def copy_collection(self, request: LexicalCopyRequest) -> None:
        span = SpanRequest(
            name=self.span_name("copy_collection"),
            metadata={"component": self.name, "source": request.source, "target": request.target},
        )
        with self._tracing.span(span) as observation:
            source = self.describe_collection(request.source)
            if source is None:
                raise LexicalCollectionNotFoundError(collection=request.source)
            with self._vendor_errors_wrapped("copy_collection", LexicalStoreOperationError):
                chunks = self._chunks(request.source)
            self.delete_collection(request.target)
            self.upsert(
                LexicalUpsertRequest(
                    collection=request.target,
                    language=source.language,
                    chunks=chunks,
                    manifest=source.manifest,
                )
            )
            observation.update(ObservationUpdate(metadata={"copied": len(chunks)}))

    @final
    def _matches(self, request: LexicalSearchRequest) -> Sequence[LexicalMatch]:
        with self._vendor_errors_wrapped("search", LexicalStoreOperationError):
            try:
                return self._search(request)
            except LexicalCollectionNotFoundError:
                return ()

    @abstractmethod
    def _upsert(self, request: LexicalUpsertRequest) -> None: ...

    @abstractmethod
    def _search(self, request: LexicalSearchRequest) -> Sequence[LexicalMatch]: ...

    @abstractmethod
    def _chunks(self, collection: str) -> tuple[Chunk, ...]: ...

    @abstractmethod
    def _delete_chunks(self, request: LexicalDeletionRequest) -> None: ...

    @abstractmethod
    def _clear_manifest(self, collection: str) -> None: ...

    @abstractmethod
    def _delete_collection(self, collection: str) -> None: ...

    @abstractmethod
    def _describe_collection(self, collection: str) -> LexicalCollection: ...

    @abstractmethod
    def _list_collections(self) -> Sequence[str]: ...
