from abc import abstractmethod
from collections.abc import Sequence
from contextlib import suppress
from itertools import batched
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

COPIED_CHUNKS_PER_PAGE = 256


class LexicalStore(ManagedClient):
    family: ClassVar[str] = "lexical_store"
    name: ClassVar[LexicalStoreName]
    operation_error = LexicalStoreOperationError

    @final
    async def upsert(self, request: LexicalUpsertRequest) -> None:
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
            await self._upsert(request)

    @final
    async def search(self, request: LexicalSearchRequest) -> tuple[RetrievedChunk, ...]:
        span = SpanRequest(
            name=self.span_name("search"),
            metadata={
                "component": self.name,
                "collection": request.collection,
                "top_k": request.top_k,
            },
        )
        with self._tracing.span(span) as observation:
            matches = [match for match in await self._matches(request) if match.relevance > 0]
            top_relevance = max((match.relevance for match in matches), default=0.0)
            retrieved_chunks = ranked_by_relevance(
                retrieved(match.chunk, score=match.relevance / top_relevance) for match in matches
            )[: request.top_k]
            observation.update(ObservationUpdate(metadata={"retrieved": len(retrieved_chunks)}))
            return retrieved_chunks

    @final
    async def delete_chunks(self, request: LexicalDeletionRequest) -> None:
        if not request.chunk_ids:
            return
        with (
            self._vendor_errors_wrapped("delete_chunks", LexicalStoreOperationError),
            suppress(LexicalCollectionNotFoundError),
        ):
            await self._delete_chunks(request)

    @final
    async def clear_manifest(self, collection: str) -> None:
        with (
            self._vendor_errors_wrapped("clear_manifest", LexicalStoreOperationError),
            suppress(LexicalCollectionNotFoundError),
        ):
            await self._clear_manifest(collection)

    @final
    async def delete_collection(self, collection: str) -> None:
        with (
            self._vendor_errors_wrapped("delete_collection", LexicalStoreOperationError),
            suppress(LexicalCollectionNotFoundError),
        ):
            await self._delete_collection(collection)

    @final
    async def describe_collection(self, collection: str) -> LexicalCollection | None:
        with self._vendor_errors_wrapped("describe_collection", LexicalStoreOperationError):
            try:
                return await self._describe_collection(collection)
            except LexicalCollectionNotFoundError:
                return None

    @final
    async def list_collections(self) -> tuple[str, ...]:
        with self._vendor_errors_wrapped("list_collections", LexicalStoreOperationError):
            return tuple(sorted(await self._list_collections()))

    @final
    async def copy_collection(self, request: LexicalCopyRequest) -> None:
        span = SpanRequest(
            name=self.span_name("copy_collection"),
            metadata={"component": self.name, "source": request.source, "target": request.target},
        )
        with self._tracing.span(span) as observation:
            source = await self.describe_collection(request.source)
            if source is None:
                raise LexicalCollectionNotFoundError(collection=request.source)
            with self._vendor_errors_wrapped("copy_collection", LexicalStoreOperationError):
                chunks = await self._chunks(request.source)
            await self.delete_collection(request.target)
            for page in batched(chunks, COPIED_CHUNKS_PER_PAGE):
                await self.upsert(
                    LexicalUpsertRequest(
                        collection=request.target, language=source.language, chunks=page
                    )
                )
            # The manifest comes last, so a copy that stops halfway never reads as a ready index.
            await self.upsert(
                LexicalUpsertRequest(
                    collection=request.target, language=source.language, manifest=source.manifest
                )
            )
            observation.update(ObservationUpdate(metadata={"copied": len(chunks)}))

    @final
    async def _matches(self, request: LexicalSearchRequest) -> Sequence[LexicalMatch]:
        with self._vendor_errors_wrapped("search", LexicalStoreOperationError):
            try:
                return await self._search(request)
            except LexicalCollectionNotFoundError:
                return ()

    @abstractmethod
    async def _upsert(self, request: LexicalUpsertRequest) -> None: ...

    @abstractmethod
    async def _search(self, request: LexicalSearchRequest) -> Sequence[LexicalMatch]: ...

    @abstractmethod
    async def _chunks(self, collection: str) -> tuple[Chunk, ...]: ...

    @abstractmethod
    async def _delete_chunks(self, request: LexicalDeletionRequest) -> None: ...

    @abstractmethod
    async def _clear_manifest(self, collection: str) -> None: ...

    @abstractmethod
    async def _delete_collection(self, collection: str) -> None: ...

    @abstractmethod
    async def _describe_collection(self, collection: str) -> LexicalCollection: ...

    @abstractmethod
    async def _list_collections(self) -> Sequence[str]: ...
