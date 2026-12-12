from collections.abc import Iterator, Sequence
from typing import override

from sqlalchemy import Engine, select
from sqlalchemy.exc import SQLAlchemyError

from ragson_sdk.core.batching import batched
from ragson_server.infrastructure.app_database.base import ChunkContextStore
from ragson_server.infrastructure.app_database.schemas import SavedChunkContext
from ragson_server.infrastructure.app_database.sql.tables import CHUNK_CONTEXTS
from ragson_server.infrastructure.app_database.sql.upsert import upsert_rows

# SQLite before 3.32 accepts at most 999 bound values in one statement.
KEYS_PER_QUERY = 500


class SqlChunkContextStore(ChunkContextStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: Engine) -> None:
        self._engine = engine

    @override
    def _load(self, keys: Sequence[str]) -> dict[str, str]:
        contexts: dict[str, str] = {}
        with self._engine.connect() as connection:
            for key_batch in batched(keys, KEYS_PER_QUERY):
                rows = connection.execute(
                    select(CHUNK_CONTEXTS).where(CHUNK_CONTEXTS.c.context_key.in_(key_batch))
                )
                contexts.update({row.context_key: row.context for row in rows})
        return contexts

    @override
    def _save(self, saved: SavedChunkContext) -> None:
        with self._engine.begin() as connection:
            upsert_rows(connection, CHUNK_CONTEXTS, [saved.model_dump()])

    @override
    def _iter_all(self) -> Iterator[SavedChunkContext]:
        with self._engine.connect() as connection:
            for row in connection.execute(select(CHUNK_CONTEXTS)):
                yield SavedChunkContext(context_key=row.context_key, context=row.context)
