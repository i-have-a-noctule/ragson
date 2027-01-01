import asyncio
from collections import defaultdict
from datetime import UTC, datetime, timedelta

from pydantic import SecretStr

from ragson_sdk.core.cancellation import finish_before_cancel
from ragson_sdk.integrations.chatgpt_plan.token_source import AccessTokenSource
from ragson_sdk.language_models.errors import (
    LanguageModelSignInExpiredError,
    LanguageModelSignInUnavailableError,
)
from ragson_server.application.providers.service import ProviderConnectionService
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability, ProviderType
from ragson_server.infrastructure.chatgpt_plan.errors import (
    ChatGPTAuthUnavailableError,
    ChatGPTPlanError,
    ChatGPTSessionEndedError,
)
from ragson_server.infrastructure.chatgpt_plan.oauth_client import ChatGPTOAuthClient
from ragson_server.infrastructure.chatgpt_plan.schemas import SESSION_SECRET_NAME, ChatGPTSession
from ragson_server.infrastructure.connections.errors import ConnectionManagementError
from ragson_server.infrastructure.connections.schemas import (
    ConnectionCheck,
    ConnectionFailureCause,
    ConnectionState,
    ConnectionStatus,
)
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

RENEWAL_MARGIN = timedelta(seconds=60)
# A token with less time left can expire on its way to OpenAI.
USABLE_MARGIN = timedelta(seconds=5)


def _sign_in_expired_status(error: ChatGPTSessionEndedError) -> ConnectionStatus:
    return ConnectionStatus(
        state=ConnectionState.FAILING,
        checked_at=datetime.now(UTC),
        checks=(
            ConnectionCheck(
                check_name=ProviderCapability.LLM.value,
                succeeded=False,
                error=str(error),
                failure_cause=ConnectionFailureCause.SIGN_IN_EXPIRED,
            ),
        ),
    )


class ChatGPTSessions:
    """The live tokens of each ChatGPT plan connection. A renewal replaces the refresh token."""

    def __init__(
        self, *, connections: ProviderConnectionService, oauth: ChatGPTOAuthClient
    ) -> None:
        self._connections = connections
        self._oauth = oauth
        # OpenAI ends a session whose refresh token is used twice, so one renewal runs at a time.
        self._renewal_locks: defaultdict[str, asyncio.Lock] = defaultdict(asyncio.Lock)
        connections.add_delete_listener(self.revoke)

    def token_source(self, connection_id: str) -> AccessTokenSource:
        return ConnectionTokenSource(sessions=self, connection_id=connection_id)

    async def session(self, connection_id: str) -> ChatGPTSession:
        credentials = await self._connections.get_credentials(connection_id)
        return ChatGPTSession.from_secret(credentials.secret(SESSION_SECRET_NAME))

    async def access_token(self, connection_id: str) -> SecretStr:
        session = await self.session(connection_id)
        if not session.expires_within(RENEWAL_MARGIN):
            return session.access_token
        try:
            return await self.renewed_access_token(connection_id, rejected=session.access_token)
        except LanguageModelSignInUnavailableError:
            if session.expires_within(USABLE_MARGIN):
                raise
            return session.access_token

    async def renewed_access_token(self, connection_id: str, *, rejected: SecretStr) -> SecretStr:
        async with self._renewal_locks[connection_id]:
            session = await self.session(connection_id)
            if session.access_token != rejected:
                return session.access_token
            # A cancel between the renewal and the save would lose the only valid refresh token.
            renewed = await finish_before_cancel(self._renewed_and_saved(connection_id, session))
            return renewed.access_token

    async def replace(self, connection_id: str, session: ChatGPTSession) -> None:
        """Waits for a renewal in flight, which would write the old session over the new one."""
        async with self._renewal_locks[connection_id]:
            await self._connections.replace_secrets(connection_id, session.as_secrets())

    async def revoke(self, connection_id: str) -> None:
        connection = await self._connections.get_connection(connection_id)
        if connection.provider_type is not ProviderType.CHATGPT_PLAN:
            return
        async with self._renewal_locks[connection_id]:
            try:
                await self._oauth.revoke(await self.session(connection_id))
            except (ChatGPTPlanError, ConnectionManagementError) as error:
                logger.warning(
                    "chatgpt_session_not_revoked", connection_id=connection_id, reason=str(error)
                )
        self._renewal_locks.pop(connection_id, None)

    async def _renewed_and_saved(
        self, connection_id: str, session: ChatGPTSession
    ) -> ChatGPTSession:
        try:
            renewed = await self._oauth.renewed(session)
        except ChatGPTSessionEndedError as error:
            logger.warning(
                "chatgpt_session_ended", connection_id=connection_id, reason=error.reason
            )
            await self._connections.save_status(connection_id, _sign_in_expired_status(error))
            raise LanguageModelSignInExpiredError(str(error)) from error
        except ChatGPTAuthUnavailableError as error:
            raise LanguageModelSignInUnavailableError(str(error)) from error
        await self._connections.replace_secrets(connection_id, renewed.as_secrets())
        logger.info("chatgpt_session_renewed", connection_id=connection_id)
        return renewed


class ConnectionTokenSource:
    """The tokens of one connection, for a language model that outlives several of them."""

    def __init__(self, *, sessions: ChatGPTSessions, connection_id: str) -> None:
        self._sessions = sessions
        self._connection_id = connection_id

    async def current(self) -> SecretStr:
        return await self._sessions.access_token(self._connection_id)

    async def renewed(self, *, rejected: SecretStr) -> SecretStr:
        return await self._sessions.renewed_access_token(self._connection_id, rejected=rejected)
