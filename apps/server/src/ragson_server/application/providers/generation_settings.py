from collections.abc import Callable
from datetime import UTC, datetime

from pydantic import ValidationError

from ragson_server.application.infrastructure.errors import InfrastructureError
from ragson_server.application.providers.schemas import DefaultTemperatures
from ragson_server.infrastructure.app_database.base import AppSettingStore
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.infrastructure.app_database.schemas import AppSettingName, AppSettingRecord
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

SETTING_STORE_FAILURES = (AppDatabaseError, InfrastructureError)


class GenerationSettingsService:
    """The saved default temperatures, else the defaults of the strategy parameters."""

    def __init__(self, *, setting_store: Callable[[], AppSettingStore]) -> None:
        self._setting_store = setting_store

    def default_temperatures(self) -> DefaultTemperatures:
        try:
            stored = self._setting_store().get(AppSettingName.DEFAULT_TEMPERATURES)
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

    def update(self, temperatures: DefaultTemperatures) -> DefaultTemperatures:
        self._setting_store().save(
            AppSettingRecord(
                name=AppSettingName.DEFAULT_TEMPERATURES,
                value=temperatures.model_dump_json(),
                updated_at=datetime.now(UTC),
            )
        )
        logger.info("default_temperatures_saved", **temperatures.model_dump())
        return temperatures
