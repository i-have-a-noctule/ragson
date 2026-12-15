from collections.abc import AsyncGenerator, Sequence
from typing import override

from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from ragson_sdk.core.batching import batched
from ragson_sdk.entity_graphs.schemas import ChunkExtraction
from ragson_server.infrastructure.app_database.base import EntityGraphRecords
from ragson_server.infrastructure.app_database.schemas import EntityGraphRecord, SavedExtraction
from ragson_server.infrastructure.app_database.sql.tables import ENTITY_EXTRACTIONS, ENTITY_GRAPHS
from ragson_server.infrastructure.app_database.sql.upsert import upsert_rows

# SQLite before 3.32 accepts at most 999 bound values in one statement.
KEYS_PER_QUERY = 500


class SqlEntityGraphRecords(EntityGraphRecords):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: AsyncEngine) -> None:
        self._engine = engine

    @override
    async def _load_extractions(self, chunk_keys: Sequence[str]) -> dict[str, ChunkExtraction]:
        extractions: dict[str, ChunkExtraction] = {}
        async with self._engine.connect() as connection:
            for key_batch in batched(chunk_keys, KEYS_PER_QUERY):
                rows = await connection.execute(
                    select(ENTITY_EXTRACTIONS).where(ENTITY_EXTRACTIONS.c.chunk_key.in_(key_batch))
                )
                extractions.update(
                    (row.chunk_key, ChunkExtraction.model_validate_json(row.payload))
                    for row in rows
                )
        return extractions

    @override
    async def _load_extractors(self, chunk_keys: Sequence[str]) -> dict[str, str]:
        extractors: dict[str, str] = {}
        columns = (ENTITY_EXTRACTIONS.c.chunk_key, ENTITY_EXTRACTIONS.c.extractor)
        async with self._engine.connect() as connection:
            for key_batch in batched(chunk_keys, KEYS_PER_QUERY):
                rows = await connection.execute(
                    select(*columns).where(ENTITY_EXTRACTIONS.c.chunk_key.in_(key_batch))
                )
                extractors.update({row.chunk_key: row.extractor for row in rows})
        return extractors

    @override
    async def _save_extraction(self, saved: SavedExtraction) -> None:
        async with self._engine.begin() as connection:
            await connection.run_sync(
                upsert_rows,
                ENTITY_EXTRACTIONS,
                [
                    {
                        "chunk_key": saved.extraction.chunk_key,
                        "extractor": saved.extractor,
                        "payload": saved.extraction.model_dump_json(),
                    }
                ],
            )

    @override
    async def _iter_extractions(self) -> AsyncGenerator[SavedExtraction]:
        async with self._engine.connect() as connection:
            async for row in await connection.stream(select(ENTITY_EXTRACTIONS)):
                yield SavedExtraction(
                    extractor=row.extractor,
                    extraction=ChunkExtraction.model_validate_json(row.payload),
                )

    @override
    async def _save_graph(self, record: EntityGraphRecord) -> None:
        async with self._engine.begin() as connection:
            await connection.run_sync(
                upsert_rows,
                ENTITY_GRAPHS,
                [
                    {
                        "graph_id": record.graph_id,
                        "knowledge_base_id": record.knowledge_base_id,
                        "payload": record.model_dump_json(),
                    }
                ],
            )

    @override
    async def _find_graph(self, graph_id: str) -> EntityGraphRecord | None:
        statement = select(ENTITY_GRAPHS.c.payload).where(ENTITY_GRAPHS.c.graph_id == graph_id)
        async with self._engine.connect() as connection:
            payload = (await connection.execute(statement)).scalar_one_or_none()
        return EntityGraphRecord.model_validate_json(payload) if payload is not None else None

    @override
    async def _list_graphs(self) -> Sequence[EntityGraphRecord]:
        async with self._engine.connect() as connection:
            payloads = (await connection.execute(select(ENTITY_GRAPHS.c.payload))).scalars().all()
        return [EntityGraphRecord.model_validate_json(payload) for payload in payloads]

    @override
    async def _delete_graph(self, graph_id: str) -> None:
        async with self._engine.begin() as connection:
            await connection.execute(
                delete(ENTITY_GRAPHS).where(ENTITY_GRAPHS.c.graph_id == graph_id)
            )
