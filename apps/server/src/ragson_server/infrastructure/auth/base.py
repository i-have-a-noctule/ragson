from abc import ABC, abstractmethod
from datetime import datetime
from typing import final

from ragson_server.infrastructure.auth.schemas import StoredAdminAccount


class AdminAccountStore(ABC):
    @final
    async def prepare(self) -> None:
        """Creates the storage. The owner awaits it once."""
        await self._prepare()

    @final
    async def get(self) -> StoredAdminAccount | None:
        return await self._get()

    @final
    async def create(self, account: StoredAdminAccount) -> None:
        await self._create(account)

    @final
    async def update_password(self, *, password_hash: str, updated_at: datetime) -> int:
        return await self._update_password(password_hash=password_hash, updated_at=updated_at)

    @final
    async def increment_session_version(self, *, updated_at: datetime) -> int:
        return await self._increment_session_version(updated_at=updated_at)

    @abstractmethod
    async def _prepare(self) -> None: ...

    @abstractmethod
    async def _get(self) -> StoredAdminAccount | None: ...

    @abstractmethod
    async def _create(self, account: StoredAdminAccount) -> None: ...

    @abstractmethod
    async def _update_password(self, *, password_hash: str, updated_at: datetime) -> int: ...

    @abstractmethod
    async def _increment_session_version(self, *, updated_at: datetime) -> int: ...
