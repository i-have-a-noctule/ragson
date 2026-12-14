from collections.abc import Callable
from datetime import UTC, datetime, timedelta

from pydantic import SecretStr

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_server.application.auth.credential_policy import check_password, check_username
from ragson_server.application.auth.errors import (
    AdminNotSetUpError,
    InvalidCredentialsError,
    InvalidSetupTokenError,
    SessionRejectedError,
    SetupAlreadyCompletedError,
    WrongCurrentPasswordError,
)
from ragson_server.application.auth.schemas import (
    AdminCredentials,
    AdminSession,
    AuthState,
    PasswordChange,
)
from ragson_server.application.auth.setup_token import SetupTokenHolder
from ragson_server.infrastructure.auth.base import AdminAccountStore
from ragson_server.infrastructure.auth.errors import (
    AdminAccountExistsError,
    InvalidSessionTokenError,
)
from ragson_server.infrastructure.auth.password_hasher import BcryptPasswordHasher
from ragson_server.infrastructure.auth.schemas import IssuedSessionToken, StoredAdminAccount
from ragson_server.infrastructure.auth.session_tokens import SessionTokenCodec

SESSION_RENEWAL_AGE = timedelta(hours=24)
FIRST_SESSION_VERSION = 1


def utc_now() -> datetime:
    return datetime.now(UTC)


class AdminAuthService:
    def __init__(
        self,
        *,
        store: AdminAccountStore,
        hasher: BcryptPasswordHasher,
        tokens: SessionTokenCodec,
        clock: Callable[[], datetime] = utc_now,
    ) -> None:
        self._store = store
        self._hasher = hasher
        self._tokens = tokens
        self._clock = clock

    @property
    def remember_device_days(self) -> int:
        return self._tokens.remembered_lifetime.days

    async def state(self, session_token: str | None) -> AuthState:
        account = await self._store.get()
        if account is None:
            return AuthState(setup_required=True, username=None)
        session = self._session_or_none(session_token, account)
        return AuthState(setup_required=False, username=session.username if session else None)

    async def set_up(
        self,
        *,
        setup_token: SetupTokenHolder,
        claimed_token: SecretStr,
        credentials: AdminCredentials,
    ) -> IssuedSessionToken:
        if await self._store.get() is not None:
            raise SetupAlreadyCompletedError()
        if not setup_token.matches(claimed_token.get_secret_value()):
            raise InvalidSetupTokenError()
        check_username(credentials.username)
        check_password(credentials.password.get_secret_value())
        now = self._clock()
        account = StoredAdminAccount(
            username=credentials.username,
            password_hash=await self._hashed(credentials.password),
            session_version=FIRST_SESSION_VERSION,
            created_at=now,
            updated_at=now,
        )
        try:
            await self._store.create(account)
        except AdminAccountExistsError as error:
            raise SetupAlreadyCompletedError() from error
        await setup_token.clear()
        return self._tokens.issue(
            username=account.username,
            session_version=account.session_version,
            remember_device=credentials.remember_device,
            now=now,
        )

    async def sign_in(self, credentials: AdminCredentials) -> IssuedSessionToken:
        account = await self._required_account()
        password = credentials.password.get_secret_value()
        if credentials.username != account.username:
            await run_blocking(BlockingPool.FILES_AND_CPU, self._hasher.verify_dummy, password)
            raise InvalidCredentialsError()
        if not await self._is_password_of(account, credentials.password):
            raise InvalidCredentialsError()
        return self._tokens.issue(
            username=account.username,
            session_version=account.session_version,
            remember_device=credentials.remember_device,
            now=self._clock(),
        )

    async def authenticate(self, session_token: str) -> AdminSession:
        account = await self._store.get()
        if account is None:
            raise SessionRejectedError(reason="no admin account")
        return self._session_for(session_token, account)

    def renew(self, session: AdminSession) -> IssuedSessionToken:
        return self._tokens.issue(
            username=session.username,
            session_version=session.session_version,
            remember_device=session.remember_device,
            now=self._clock(),
        )

    async def sign_out(self) -> None:
        await self._store.increment_session_version(updated_at=self._clock())

    async def change_password(
        self, change: PasswordChange, *, remember_device: bool
    ) -> IssuedSessionToken:
        account = await self._required_account()
        if not await self._is_password_of(account, change.current_password):
            raise WrongCurrentPasswordError()
        new_session_version = await self._store_new_password(change.new_password)
        return self._tokens.issue(
            username=account.username,
            session_version=new_session_version,
            remember_device=remember_device,
            now=self._clock(),
        )

    async def reset_password(self, new_password: SecretStr) -> str:
        account = await self._required_account()
        await self._store_new_password(new_password)
        return account.username

    async def _hashed(self, password: SecretStr) -> str:
        return await run_blocking(
            BlockingPool.FILES_AND_CPU, self._hasher.hash, password.get_secret_value()
        )

    async def _is_password_of(self, account: StoredAdminAccount, password: SecretStr) -> bool:
        return await run_blocking(
            BlockingPool.FILES_AND_CPU,
            self._hasher.verify,
            password.get_secret_value(),
            account.password_hash,
        )

    async def _store_new_password(self, new_password: SecretStr) -> int:
        password = new_password.get_secret_value()
        check_password(password)
        return await self._store.update_password(
            password_hash=await self._hashed(new_password), updated_at=self._clock()
        )

    async def _required_account(self) -> StoredAdminAccount:
        account = await self._store.get()
        if account is None:
            raise AdminNotSetUpError()
        return account

    def _session_for(self, session_token: str, account: StoredAdminAccount) -> AdminSession:
        try:
            claims = self._tokens.read(session_token)
        except InvalidSessionTokenError as error:
            raise SessionRejectedError(reason=error.reason) from error
        is_current_session = (
            claims.username == account.username
            and claims.session_version == account.session_version
        )
        if not is_current_session:
            raise SessionRejectedError(reason="session was signed out")
        is_renewal_due = self._clock() - claims.issued_at >= SESSION_RENEWAL_AGE
        return AdminSession(
            username=claims.username,
            session_version=claims.session_version,
            remember_device=claims.remember_device,
            needs_renewal=claims.remember_device and is_renewal_due,
        )

    def _session_or_none(
        self, session_token: str | None, account: StoredAdminAccount
    ) -> AdminSession | None:
        if not session_token:
            return None
        try:
            return self._session_for(session_token, account)
        except SessionRejectedError:
            return None
