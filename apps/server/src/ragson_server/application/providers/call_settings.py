import threading
from collections.abc import Callable
from datetime import UTC, datetime

from ragson_server.application.infrastructure.errors import InfrastructureError
from ragson_server.application.providers.schemas import ModelCallSettings, ModelCallSettingsUpdate
from ragson_server.infrastructure.app_database.base import AppSettingStore
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.infrastructure.app_database.schemas import AppSettingName, AppSettingRecord
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

SETTING_STORE_FAILURES = (AppDatabaseError, InfrastructureError)


class ModelCallSettingsService:
    """The attempts per model call: the saved app setting, else PROVIDER_MAX_ATTEMPTS."""

    def __init__(
        self, *, setting_store: Callable[[], AppSettingStore], default_attempts_per_call: int
    ) -> None:
        self._setting_store = setting_store
        self._default_attempts_per_call = default_attempts_per_call
        self._lock = threading.Lock()
        self._cached_store: AppSettingStore | None = None
        self._cached_attempts_per_call = default_attempts_per_call

    def attempts_per_call(self) -> int:
        """Runs on every model call, so it reads the store only after the app database changes."""
        try:
            store = self._setting_store()
        except SETTING_STORE_FAILURES as error:
            logger.warning("model_call_settings_unavailable", error=str(error))
            return self._default_attempts_per_call
        with self._lock:
            if store is not self._cached_store:
                stored_attempts_per_call = self._stored_attempts_per_call(store)
                # A failed read is not cached, so the next call reads the saved value again.
                if stored_attempts_per_call is None:
                    return self._default_attempts_per_call
                self._cached_attempts_per_call = stored_attempts_per_call
                self._cached_store = store
            return self._cached_attempts_per_call

    def settings_view(self) -> ModelCallSettings:
        return ModelCallSettings(
            attempts_per_call=self.attempts_per_call(),
            default_attempts_per_call=self._default_attempts_per_call,
        )

    def update(self, update: ModelCallSettingsUpdate) -> ModelCallSettings:
        store = self._setting_store()
        store.save(
            AppSettingRecord(
                name=AppSettingName.MODEL_CALL_ATTEMPTS,
                value=str(update.attempts_per_call),
                updated_at=datetime.now(UTC),
            )
        )
        with self._lock:
            self._cached_store = store
            self._cached_attempts_per_call = update.attempts_per_call
        logger.info("model_call_settings_saved", attempts_per_call=update.attempts_per_call)
        return self.settings_view()

    def _stored_attempts_per_call(self, store: AppSettingStore) -> int | None:
        try:
            stored = store.get(AppSettingName.MODEL_CALL_ATTEMPTS)
        except SETTING_STORE_FAILURES as error:
            logger.warning("model_call_settings_unavailable", error=str(error))
            return None
        if stored is None:
            return self._default_attempts_per_call
        return int(stored.value)
