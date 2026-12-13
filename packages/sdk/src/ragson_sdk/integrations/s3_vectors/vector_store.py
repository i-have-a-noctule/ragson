from collections.abc import Sequence
from typing import ClassVar, override

from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.cancellation import finish_before_cancel
from ragson_sdk.integrations.s3_vectors.bucket import (
    S3_VECTORS_ERRORS,
    S3VectorsBucket,
    ensure_within_limits,
)
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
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


class S3VectorsVectorStore(VectorStore):
    name: ClassVar[VectorStoreName] = VectorStoreName.S3_VECTORS
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = S3_VECTORS_ERRORS

    def __init__(
        self,
        *,
        bucket: str,
        region_name: str,
        access_key_id: str | None = None,
        secret_access_key: str | None = None,
        session_token: str | None = None,
        profile_name: str | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._vector_bucket = S3VectorsBucket(
            bucket=bucket,
            region_name=region_name,
            access_key_id=access_key_id,
            secret_access_key=secret_access_key,
            session_token=session_token,
            profile_name=profile_name,
        )

    @override
    async def _connect(self) -> None:
        # A cancel waits for the thread, so the close that follows finds the open client.
        await finish_before_cancel(run_blocking(BlockingPool.SYNC_STORE, self._vector_bucket.open))

    @override
    async def _ping(self) -> bool:
        return await run_blocking(BlockingPool.SYNC_STORE, self._vector_bucket.ping)

    @override
    async def _server_version(self) -> str | None:
        return None

    @override
    async def _close(self) -> None:
        await run_blocking(BlockingPool.SYNC_STORE, self._vector_bucket.close)

    @override
    def _ensure_accepts(self, chunk: Chunk) -> None:
        ensure_within_limits(chunk)

    @override
    async def _upsert(self, request: VectorUpsertRequest) -> None:
        await finish_before_cancel(
            run_blocking(BlockingPool.SYNC_STORE, self._vector_bucket.upsert, request)
        )

    @override
    async def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        return await run_blocking(BlockingPool.SYNC_STORE, self._vector_bucket.query, request)

    @override
    async def _fetch(self, request: ChunkFetchRequest) -> tuple[Chunk, ...]:
        return await run_blocking(BlockingPool.SYNC_STORE, self._vector_bucket.fetch, request)

    @override
    async def _fetch_vectors(self, collection: str) -> tuple[StoredVector, ...]:
        return await run_blocking(
            BlockingPool.SYNC_STORE, self._vector_bucket.fetch_vectors, collection
        )

    @override
    async def _vectors_of(self, request: ChunkVectorsRequest) -> tuple[StoredVector, ...]:
        return await run_blocking(BlockingPool.SYNC_STORE, self._vector_bucket.vectors_of, request)

    @override
    async def _delete_chunks(self, request: ChunkDeletionRequest) -> None:
        await finish_before_cancel(
            run_blocking(BlockingPool.SYNC_STORE, self._vector_bucket.delete_chunks, request)
        )

    @override
    async def _delete_collection(self, collection: str) -> None:
        await finish_before_cancel(
            run_blocking(BlockingPool.SYNC_STORE, self._vector_bucket.delete_collection, collection)
        )

    @override
    async def _describe_collection(self, collection: str) -> VectorCollection | None:
        return await run_blocking(
            BlockingPool.SYNC_STORE, self._vector_bucket.describe_collection, collection
        )

    @override
    async def _read_manifest(self, collection: str) -> CollectionManifest | None:
        return await run_blocking(
            BlockingPool.SYNC_STORE, self._vector_bucket.read_manifest, collection
        )

    @override
    async def _list_collections(self) -> Sequence[str]:
        return await run_blocking(BlockingPool.SYNC_STORE, self._vector_bucket.list_collections)
