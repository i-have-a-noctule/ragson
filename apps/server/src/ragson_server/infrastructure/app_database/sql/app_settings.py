from datetime import UTC, datetime
from typing import override

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from ragson_sdk.core.schemas import JsonObject
from ragson_server.infrastructure.app_database.base import AppSettingStore
from ragson_server.infrastructure.app_database.schemas import AppSettingName, AppSettingRecord
from ragson_server.infrastructure.app_database.sql.tables import APP_SETTINGS
from ragson_server.infrastructure.app_database.sql.upsert import upsert_rows


class SqlAppSettingStore(AppSettingStore):
    vendor_errors = (SQLAlchemyError,)

    def __init__(self, *, engine: AsyncEngine) -> None:
        self._engine = engine

    @override
    async def _get(self, name: AppSettingName) -> AppSettingRecord | None:
        async with self._engine.connect() as connection:
            row = (
                (
                    await connection.execute(
                        select(APP_SETTINGS).where(APP_SETTINGS.c.name == name.value)
                    )
                )
                .mappings()
                .first()
            )
        if row is None:
            return None
        return AppSettingRecord(
            name=AppSettingName(row["name"]),
            value=row["value"],
            updated_at=datetime.fromisoformat(row["updated_at"]),
        )

    @override
    async def _save(self, setting: AppSettingRecord) -> None:
        stored_row: JsonObject = {
            "name": setting.name.value,
            "value": setting.value,
            "updated_at": setting.updated_at.astimezone(UTC).isoformat(),
        }
        async with self._engine.begin() as connection:
            await connection.run_sync(upsert_rows, APP_SETTINGS, [stored_row])
