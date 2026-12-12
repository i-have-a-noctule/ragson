from abc import ABC, abstractmethod
from datetime import datetime
from typing import final

from ragson_server.infrastructure.auth.schemas import StoredAdminAccount


class AdminAccountStore(ABC):
    @final
    def get(self) -> StoredAdminAccount | None:
        return self._get()

    @final
    def create(self, account: StoredAdminAccount) -> None:
        self._create(account)

    @final
    def update_password(self, *, password_hash: str, updated_at: datetime) -> int:
        return self._update_password(password_hash=password_hash, updated_at=updated_at)

    @final
    def increment_session_version(self, *, updated_at: datetime) -> int:
        return self._increment_session_version(updated_at=updated_at)

    @abstractmethod
    def _get(self) -> StoredAdminAccount | None: ...

    @abstractmethod
    def _create(self, account: StoredAdminAccount) -> None: ...

    @abstractmethod
    def _update_password(self, *, password_hash: str, updated_at: datetime) -> int: ...

    @abstractmethod
    def _increment_session_version(self, *, updated_at: datetime) -> int: ...
