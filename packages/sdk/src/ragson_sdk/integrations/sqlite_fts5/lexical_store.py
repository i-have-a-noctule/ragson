import sqlite3
from collections.abc import Sequence
from pathlib import Path
from typing import ClassVar, override

from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.cancellation import finish_before_cancel
from ragson_sdk.integrations.sqlite_fts5.database import SqliteFts5Database
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.lexical_stores.schemas import (
    LexicalCollection,
    LexicalDeletionRequest,
    LexicalMatch,
    LexicalSearchRequest,
    LexicalStoreName,
    LexicalUpsertRequest,
)
from ragson_sdk.tracing.base import TracingRuntime


class SqliteFts5LexicalStore(LexicalStore):
    name: ClassVar[LexicalStoreName] = LexicalStoreName.SQLITE_FTS5
    vendor_errors: ClassVar[tuple[type[Exception], ...]] = (sqlite3.Error,)

    def __init__(self, *, database_path: Path, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self._database = SqliteFts5Database(database_path=database_path)

    @override
    async def _connect(self) -> None:
        # A cancel waits for the thread, so the close that follows finds the open connection.
        await finish_before_cancel(run_blocking(BlockingPool.SYNC_STORE, self._database.open))

    @override
    async def _ping(self) -> bool:
        return await run_blocking(BlockingPool.SYNC_STORE, self._database.ping)

    @override
    async def _server_version(self) -> str | None:
        return sqlite3.sqlite_version

    @override
    async def _close(self) -> None:
        await run_blocking(BlockingPool.SYNC_STORE, self._database.close)

    @override
    async def _upsert(self, request: LexicalUpsertRequest) -> None:
        await finish_before_cancel(
            run_blocking(BlockingPool.SYNC_STORE, self._database.upsert, request)
        )

    @override
    async def _search(self, request: LexicalSearchRequest) -> Sequence[LexicalMatch]:
        return await run_blocking(BlockingPool.SYNC_STORE, self._database.search, request)

    @override
    async def _chunks(self, collection: str) -> tuple[Chunk, ...]:
        return await run_blocking(BlockingPool.SYNC_STORE, self._database.chunks, collection)

    @override
    async def _delete_chunks(self, request: LexicalDeletionRequest) -> None:
        await finish_before_cancel(
            run_blocking(BlockingPool.SYNC_STORE, self._database.delete_chunks, request)
        )

    @override
    async def _clear_manifest(self, collection: str) -> None:
        await finish_before_cancel(
            run_blocking(BlockingPool.SYNC_STORE, self._database.clear_manifest, collection)
        )

    @override
    async def _delete_collection(self, collection: str) -> None:
        await finish_before_cancel(
            run_blocking(BlockingPool.SYNC_STORE, self._database.delete_collection, collection)
        )

    @override
    async def _describe_collection(self, collection: str) -> LexicalCollection:
        return await run_blocking(
            BlockingPool.SYNC_STORE, self._database.describe_collection, collection
        )

    @override
    async def _list_collections(self) -> Sequence[str]:
        return await run_blocking(BlockingPool.SYNC_STORE, self._database.list_collections)
