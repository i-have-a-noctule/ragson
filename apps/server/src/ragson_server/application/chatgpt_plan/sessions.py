import asyncio
from collections import defaultdict

from pydantic import SecretStr

from ragson_server.application.providers.service import ProviderConnectionService
from ragson_server.infrastructure.chatgpt_plan.schemas import SESSION_SECRET_NAME, ChatGPTSession


class ChatGPTSessions:
    """The live tokens of each ChatGPT plan connection."""

    def __init__(self, *, connections: ProviderConnectionService) -> None:
        self._connections = connections
        self._renewal_locks: defaultdict[str, asyncio.Lock] = defaultdict(asyncio.Lock)

    async def session(self, connection_id: str) -> ChatGPTSession:
        credentials = await self._connections.get_credentials(connection_id)
        return ChatGPTSession.from_secret(credentials.secret(SESSION_SECRET_NAME))

    async def access_token(self, connection_id: str) -> SecretStr:
        return (await self.session(connection_id)).access_token

    async def replace(self, connection_id: str, session: ChatGPTSession) -> None:
        async with self._renewal_locks[connection_id]:
            await self._connections.replace_secrets(connection_id, session.as_secrets())
