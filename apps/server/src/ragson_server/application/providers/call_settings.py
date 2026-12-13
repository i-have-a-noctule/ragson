from datetime import UTC, datetime

from ragson_server.application.infrastructure.errors import InfrastructureError
from ragson_server.application.providers.schemas import ModelCallSettings, ModelCallSettingsUpdate
from ragson_server.infrastructure.app_database.base import AppDatabaseOpener
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.infrastructure.app_database.schemas import AppSettingName, AppSettingRecord
from ragson_server.infrastructure.connections.errors import ConnectionManagementError
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

SETTING_STORE_FAILURES = (AppDatabaseError, InfrastructureError, ConnectionManagementError)


class ModelCallSettingsService:
    """The attempts per model call: the saved app setting, else PROVIDER_MAX_ATTEMPTS.

    The value stays in memory, because every model call reads it. `reload` brings it up to date
    at startup, before each experiment and when another app database becomes active. A failed
    read keeps the last value.
    """

    def __init__(
        self, *, open_app_database: AppDatabaseOpener, default_attempts_per_call: int
    ) -> None:
        self._open_app_database = open_app_database
        self._default_attempts_per_call = default_attempts_per_call
        self._attempts_per_call = default_attempts_per_call

    def attempts_per_call(self) -> int:
        return self._attempts_per_call

    async def reload(self) -> None:
        try:
            async with self._open_app_database() as app_database:
                stored = await app_database.app_settings.get(AppSettingName.MODEL_CALL_ATTEMPTS)
        except SETTING_STORE_FAILURES as error:
            logger.warning("model_call_settings_unavailable", error=str(error))
            return
        self._attempts_per_call = (
            self._default_attempts_per_call if stored is None else int(stored.value)
        )

    async def settings_view(self) -> ModelCallSettings:
        await self.reload()
        return self._view()

    async def update(self, update: ModelCallSettingsUpdate) -> ModelCallSettings:
        async with self._open_app_database() as app_database:
            await app_database.app_settings.save(
                AppSettingRecord(
                    name=AppSettingName.MODEL_CALL_ATTEMPTS,
                    value=str(update.attempts_per_call),
                    updated_at=datetime.now(UTC),
                )
            )
        self._attempts_per_call = update.attempts_per_call
        logger.info("model_call_settings_saved", attempts_per_call=update.attempts_per_call)
        return self._view()

    def _view(self) -> ModelCallSettings:
        return ModelCallSettings(
            attempts_per_call=self._attempts_per_call,
            default_attempts_per_call=self._default_attempts_per_call,
        )
