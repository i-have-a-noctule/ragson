import secrets
from urllib.parse import urlsplit

from pydantic import SecretStr

from ragson_server.application.chatgpt_plan.errors import SignInRefusedError
from ragson_server.application.chatgpt_plan.pending_sign_ins import PendingSignIns
from ragson_server.application.chatgpt_plan.schemas import (
    PendingSignIn,
    ReauthorizedConnection,
    SignInCallback,
    SignInFailure,
    SignInOutcome,
)
from ragson_server.application.chatgpt_plan.sessions import ChatGPTSessions
from ragson_server.application.connections.service import UNVERIFIED_STATUS
from ragson_server.application.providers.service import ProviderConnectionService
from ragson_server.infrastructure.catalogs.provider_catalog import provider_type_spec
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability, ProviderType
from ragson_server.infrastructure.chatgpt_plan.errors import ChatGPTPlanError
from ragson_server.infrastructure.chatgpt_plan.oauth_client import ChatGPTOAuthClient
from ragson_server.infrastructure.chatgpt_plan.schemas import AuthorizationAttempt, ChatGPTSession
from ragson_server.infrastructure.connections.errors import (
    InvalidConnectionConfigurationError,
    SecretDecryptionError,
    SecretsStorageUnavailableError,
    UnknownConnectionError,
)
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

# OpenAI accepts this exact host and path, with any port. `localhost` is another address for it.
CALLBACK_HOST = "127.0.0.1"
CALLBACK_PATH = "/auth/callback"
DEFAULT_HTTP_PORT = 80
STATE_BYTES = 32
CODE_VERIFIER_BYTES = 64
DECLINED_ERROR = "access_denied"
SECRETS_DISABLED_DETAIL = (
    "Ragson can not save a sign-in without a key; set PROVIDER_SECRETS_MASTER_KEYS"
)


def _callback_uri(console_origin: str) -> str:
    port = urlsplit(console_origin).port or DEFAULT_HTTP_PORT
    return f"http://{CALLBACK_HOST}:{port}{CALLBACK_PATH}"


class ChatGPTSignIn:
    """The trip of the browser to OpenAI and back, and the connection that it leaves."""

    def __init__(
        self,
        *,
        connections: ProviderConnectionService,
        sessions: ChatGPTSessions,
        oauth: ChatGPTOAuthClient,
        pending: PendingSignIns,
    ) -> None:
        self._connections = connections
        self._sessions = sessions
        self._oauth = oauth
        self._pending = pending

    async def start(self, *, console_origin: str, connection_id: str | None) -> str:
        """The address of OpenAI where the browser goes on."""
        if not self._connections.secrets_storage_available:
            raise SecretsStorageUnavailableError(SECRETS_DISABLED_DETAIL)
        connection = await self._reauthorized(connection_id) if connection_id is not None else None
        attempt = AuthorizationAttempt(
            state=secrets.token_urlsafe(STATE_BYTES),
            nonce=secrets.token_urlsafe(STATE_BYTES),
            code_verifier=SecretStr(secrets.token_urlsafe(CODE_VERIFIER_BYTES)),
            redirect_uri=_callback_uri(console_origin),
        )
        self._pending.add(attempt, console_origin=console_origin, connection=connection)
        return self._oauth.authorize_url(
            attempt, signed_in=connection.session if connection is not None else None
        )

    async def finish(self, callback: SignInCallback) -> SignInOutcome:
        pending = self._pending.take(callback.state)
        connection_id = pending.connection.connection_id if pending.connection is not None else None
        failure: SignInFailure | None = None
        try:
            session = await self._granted_session(callback, pending)
            connection_id = await self._saved_connection_id(session, pending.connection)
        except SignInRefusedError as error:
            logger.warning("chatgpt_sign_in_refused", failure=error.failure, reason=error.reason)
            failure = error.failure
        return SignInOutcome(
            console_origin=pending.console_origin,
            connection_id=connection_id,
            is_new_connection=pending.connection is None,
            failure=failure,
        )

    async def _reauthorized(self, connection_id: str) -> ReauthorizedConnection:
        connection = await self._connections.get_connection(connection_id)
        if connection.provider_type is not ProviderType.CHATGPT_PLAN:
            raise InvalidConnectionConfigurationError(
                f"{connection_id} is not a ChatGPT subscription"
            )
        try:
            session = await self._sessions.session(connection_id)
        except SecretDecryptionError:
            session = None
        return ReauthorizedConnection(
            connection_id=connection_id, session=session, account_hints=connection.secret_hints
        )

    async def _granted_session(
        self, callback: SignInCallback, pending: PendingSignIn
    ) -> ChatGPTSession:
        if callback.error is not None:
            is_declined = callback.error == DECLINED_ERROR
            raise SignInRefusedError(
                "declined" if is_declined else "failed", reason="OpenAI returned an error"
            )
        if callback.issuer not in (None, self._oauth.issuer):
            raise SignInRefusedError("failed", reason="another issuer answered")
        if callback.code is None:
            raise SignInRefusedError("failed", reason="the answer holds no code")
        try:
            session = await self._oauth.exchanged(
                callback.code,
                client_id=_issued_client_id(callback, pending.connection),
                attempt=pending.attempt,
            )
        except ChatGPTPlanError as error:
            raise SignInRefusedError("failed", reason=str(error)) from error
        if not session.allows_plan_usage:
            raise SignInRefusedError("plan_usage_missing", reason="the grant has no plan usage")
        return session

    async def _saved_connection_id(
        self, session: ChatGPTSession, connection: ReauthorizedConnection | None
    ) -> str:
        if connection is None:
            created = await self._connections.create_signed_in_connection(
                ProviderType.CHATGPT_PLAN.value,
                display_name=provider_type_spec(ProviderType.CHATGPT_PLAN).display_name,
                enabled_capabilities=(ProviderCapability.LLM.value,),
                secrets=session.as_secrets(),
                secret_hints=session.hints,
            )
            return created.connection_id
        if not connection.is_same_account(session):
            raise SignInRefusedError("wrong_account", reason="another account signed in")
        try:
            await self._sessions.replace(connection.connection_id, session)
        except UnknownConnectionError as error:
            raise SignInRefusedError("failed", reason=str(error)) from error
        await self._connections.save_status(connection.connection_id, UNVERIFIED_STATUS)
        logger.info("chatgpt_session_replaced", connection_id=connection.connection_id)
        return connection.connection_id


def _issued_client_id(callback: SignInCallback, connection: ReauthorizedConnection | None) -> str:
    saved_session = connection.session if connection is not None else None
    saved_client_id = saved_session.client_id if saved_session is not None else None
    if saved_client_id is not None and callback.client_id in (None, saved_client_id):
        return saved_client_id
    if saved_client_id is not None or callback.client_id is None:
        raise SignInRefusedError("failed", reason="the answer names no usable client")
    return callback.client_id
