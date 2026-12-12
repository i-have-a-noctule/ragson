from datetime import UTC, datetime, timedelta

import pytest
from pydantic import SecretStr

from ragson_server.application.auth.credential_policy import check_password, check_username
from ragson_server.application.auth.errors import (
    AdminNotSetUpError,
    InvalidCredentialsError,
    InvalidSetupTokenError,
    PasswordPolicyError,
    SessionRejectedError,
    SetupAlreadyCompletedError,
    UsernamePolicyError,
    WrongCurrentPasswordError,
)
from ragson_server.application.auth.schemas import AdminCredentials, PasswordChange
from ragson_server.application.auth.service import AdminAuthService
from ragson_server.application.auth.setup_token import SetupTokenHolder
from ragson_server.infrastructure.auth.errors import AdminAccountStoreError
from ragson_server.infrastructure.auth.password_hasher import BcryptPasswordHasher
from ragson_server.infrastructure.auth.session_tokens import SessionTokenCodec
from ragson_server.infrastructure.auth.sqlite.admin_account_store import SQLiteAdminAccountStore

FAST_BCRYPT_COST = 4
PASSWORD = "correct horse battery"
NEW_PASSWORD = "staple battery horse"
USERNAME = "bryan"
DATABASE_FILE_NAME = "providers.sqlite3"
SIGNING_KEY = b"k" * 32


class MovableClock:
    def __init__(self) -> None:
        self.now = datetime.now(UTC)

    def __call__(self) -> datetime:
        return self.now


def build_service(tmp_path, clock: MovableClock | None = None) -> AdminAuthService:
    return AdminAuthService(
        store=SQLiteAdminAccountStore(database_path=tmp_path / DATABASE_FILE_NAME),
        hasher=BcryptPasswordHasher(cost=FAST_BCRYPT_COST),
        tokens=SessionTokenCodec(
            signing_key=SIGNING_KEY,
            remembered_lifetime=timedelta(days=7),
            unremembered_lifetime=timedelta(hours=24),
        ),
        clock=clock or MovableClock(),
    )


def credentials(
    username: str = USERNAME, password: str = PASSWORD, *, remember_device: bool = True
) -> AdminCredentials:
    return AdminCredentials(
        username=username, password=SecretStr(password), remember_device=remember_device
    )


def set_up_admin(service: AdminAuthService, *, remember_device: bool = True) -> str:
    holder = SetupTokenHolder()
    setup_token = holder.issue()
    issued = service.set_up(
        setup_token=holder,
        claimed_token=SecretStr(setup_token),
        credentials=credentials(remember_device=remember_device),
    )
    return issued.token


def test_the_setup_token_matches_only_while_issued():
    holder = SetupTokenHolder()
    assert not holder.matches("anything")

    setup_token = holder.issue()
    assert holder.matches(setup_token)
    assert not holder.matches("wrong")

    holder.clear()
    assert not holder.matches(setup_token)


def test_the_credential_policy_limits():
    check_password("a" * 12)
    check_username("bryan.duarte-1")
    with pytest.raises(PasswordPolicyError):
        check_password("a" * 11)
    with pytest.raises(PasswordPolicyError):
        check_password("é" * 37)
    with pytest.raises(UsernamePolicyError):
        check_username("no spaces")
    with pytest.raises(UsernamePolicyError):
        check_username("bryan\n")


def test_setup_creates_the_admin_once_and_burns_the_token(tmp_path):
    service = build_service(tmp_path)
    holder = SetupTokenHolder()
    setup_token = holder.issue()
    assert service.state(None).setup_required

    with pytest.raises(InvalidSetupTokenError):
        service.set_up(
            setup_token=holder, claimed_token=SecretStr("wrong"), credentials=credentials()
        )
    issued = service.set_up(
        setup_token=holder, claimed_token=SecretStr(setup_token), credentials=credentials()
    )
    with pytest.raises(SetupAlreadyCompletedError):
        service.set_up(
            setup_token=holder, claimed_token=SecretStr(setup_token), credentials=credentials()
        )

    assert not holder.matches(setup_token)
    state = service.state(issued.token)
    assert (state.setup_required, state.username) == (False, USERNAME)


def test_setup_refuses_a_weak_password_and_keeps_the_token(tmp_path):
    service = build_service(tmp_path)
    holder = SetupTokenHolder()
    setup_token = holder.issue()

    with pytest.raises(PasswordPolicyError):
        service.set_up(
            setup_token=holder,
            claimed_token=SecretStr(setup_token),
            credentials=credentials(password="short"),
        )

    assert holder.matches(setup_token)
    assert service.state(None).setup_required


def test_sign_in_needs_the_right_username_and_password(tmp_path):
    service = build_service(tmp_path)
    with pytest.raises(AdminNotSetUpError):
        service.sign_in(credentials())
    set_up_admin(service)

    issued = service.sign_in(credentials())

    assert service.authenticate(issued.token).username == USERNAME
    with pytest.raises(InvalidCredentialsError):
        service.sign_in(credentials(username="someone"))
    with pytest.raises(InvalidCredentialsError):
        service.sign_in(credentials(password="wrong password here"))


def test_a_session_asks_for_renewal_after_a_day(tmp_path):
    clock = MovableClock()
    real_now = clock.now
    clock.now = real_now - timedelta(hours=25)
    service = build_service(tmp_path, clock)
    session_token = set_up_admin(service)
    assert not service.authenticate(session_token).needs_renewal

    clock.now = real_now
    session = service.authenticate(session_token)

    assert session.needs_renewal
    renewed = service.renew(session)
    assert not service.authenticate(renewed.token).needs_renewal


def test_an_unremembered_session_never_renews_and_ends_after_a_day(tmp_path):
    clock = MovableClock()
    real_now = clock.now
    clock.now = real_now - timedelta(hours=23)
    service = build_service(tmp_path, clock)
    recent_session_token = set_up_admin(service, remember_device=False)
    clock.now = real_now - timedelta(hours=25)
    old_session_token = service.sign_in(credentials(remember_device=False)).token

    clock.now = real_now
    session = service.authenticate(recent_session_token)

    assert not session.remember_device
    assert not session.needs_renewal
    with pytest.raises(SessionRejectedError):
        service.authenticate(old_session_token)


def test_a_password_change_keeps_the_mode_of_the_session(tmp_path):
    service = build_service(tmp_path)
    set_up_admin(service)

    issued = service.change_password(
        PasswordChange(current_password=SecretStr(PASSWORD), new_password=SecretStr(NEW_PASSWORD)),
        remember_device=False,
    )

    assert not issued.remember_device
    assert service.remember_device_days == 7


def test_sign_out_rejects_every_older_session(tmp_path):
    service = build_service(tmp_path)
    session_token = set_up_admin(service)

    service.sign_out()

    with pytest.raises(SessionRejectedError):
        service.authenticate(session_token)
    assert service.state(session_token).username is None


def test_a_password_change_keeps_the_new_session_and_rejects_the_old(tmp_path):
    service = build_service(tmp_path)
    old_session_token = set_up_admin(service)

    with pytest.raises(WrongCurrentPasswordError):
        service.change_password(
            PasswordChange(
                current_password=SecretStr("not the password"),
                new_password=SecretStr(NEW_PASSWORD),
            ),
            remember_device=True,
        )
    issued = service.change_password(
        PasswordChange(current_password=SecretStr(PASSWORD), new_password=SecretStr(NEW_PASSWORD)),
        remember_device=True,
    )

    assert service.authenticate(issued.token).username == USERNAME
    with pytest.raises(SessionRejectedError):
        service.authenticate(old_session_token)
    service.sign_in(credentials(password=NEW_PASSWORD))


def test_a_reset_sets_the_password_and_signs_out_every_browser(tmp_path):
    service = build_service(tmp_path)
    with pytest.raises(AdminNotSetUpError):
        service.reset_password(SecretStr(NEW_PASSWORD))
    session_token = set_up_admin(service)

    username = service.reset_password(SecretStr(NEW_PASSWORD))

    assert username == USERNAME
    with pytest.raises(SessionRejectedError):
        service.authenticate(session_token)
    service.sign_in(credentials(password=NEW_PASSWORD))


def test_a_broken_store_never_reopens_setup(tmp_path):
    service = build_service(tmp_path)
    (tmp_path / DATABASE_FILE_NAME).unlink()
    (tmp_path / DATABASE_FILE_NAME).mkdir()

    with pytest.raises(AdminAccountStoreError):
        service.state(None)
