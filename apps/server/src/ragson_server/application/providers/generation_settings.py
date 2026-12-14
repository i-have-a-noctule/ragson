from datetime import UTC, datetime

from pydantic import ValidationError

from ragson_server.application.infrastructure.errors import InfrastructureError
from ragson_server.application.providers.schemas import DefaultTemperatures
from ragson_server.infrastructure.app_database.base import AppDatabaseOpener
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.infrastructure.app_database.schemas import AppSettingName, AppSettingRecord
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

SETTING_STORE_FAILURES = (AppDatabaseError, InfrastructureError)


class GenerationSettingsService:
    """The saved default temperatures, else the defaults of the strategy parameters."""

    def __init__(self, *, open_app_database: AppDatabaseOpener) -> None:
        self._open_app_database = open_app_database

    async def default_temperatures(self) -> DefaultTemperatures:
        try:
            async with self._open_app_database() as app_database:
                stored = await app_database.app_settings.get(AppSettingName.DEFAULT_TEMPERATURES)
        except SETTING_STORE_FAILURES as error:
            logger.warning("default_temperatures_unavailable", error=str(error))
            return DefaultTemperatures()
        if stored is None:
            return DefaultTemperatures()
        try:
            return DefaultTemperatures.model_validate_json(stored.value)
        except ValidationError as error:
            logger.warning("default_temperatures_unreadable", error=str(error))
            return DefaultTemperatures()

    async def update(self, temperatures: DefaultTemperatures) -> DefaultTemperatures:
        async with self._open_app_database() as app_database:
            await app_database.app_settings.save(
                AppSettingRecord(
                    name=AppSettingName.DEFAULT_TEMPERATURES,
                    value=temperatures.model_dump_json(),
                    updated_at=datetime.now(UTC),
                )
            )
        logger.info("default_temperatures_saved", **temperatures.model_dump())
        return temperatures
