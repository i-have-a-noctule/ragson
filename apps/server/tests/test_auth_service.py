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
from ragson_server.application.auth.setup_token import (
    SetupTokenHolder,
    setup_banner,
    setup_link,
)
from ragson_server.infrastructure.auth.errors import AdminAccountStoreError
from ragson_server.infrastructure.auth.password_hasher import BcryptPasswordHasher
from ragson_server.infrastructure.auth.session_tokens import SessionTokenCodec
from tests.conftest import prepared_admin_account_store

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
        store=prepared_admin_account_store(tmp_path / DATABASE_FILE_NAME),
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


async def set_up_admin(service: AdminAuthService, *, remember_device: bool = True) -> str:
    holder = SetupTokenHolder()
    setup_token = await holder.issue()
    issued = await service.set_up(
        setup_token=holder,
        claimed_token=SecretStr(setup_token),
        credentials=credentials(remember_device=remember_device),
    )
    return issued.token


def test_the_banner_shows_a_link_that_carries_the_token_in_the_fragment():
    link = setup_link("7c1e0b9a", console_origin="http://localhost:8080")

    assert link == "http://localhost:8080/setup#token=7c1e0b9a"
    assert link in setup_banner(link)


async def test_the_setup_token_matches_only_while_issued():
    holder = SetupTokenHolder()
    assert not holder.matches("anything")

    setup_token = await holder.issue()
    assert holder.matches(setup_token)
    assert not holder.matches("wrong")

    await holder.clear()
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


async def test_setup_creates_the_admin_once_and_burns_the_token(tmp_path):
    service = build_service(tmp_path)
    holder = SetupTokenHolder()
    setup_token = await holder.issue()
    assert (await service.state(None)).setup_required

    with pytest.raises(InvalidSetupTokenError):
        await service.set_up(
            setup_token=holder, claimed_token=SecretStr("wrong"), credentials=credentials()
        )
    issued = await service.set_up(
        setup_token=holder, claimed_token=SecretStr(setup_token), credentials=credentials()
    )
    with pytest.raises(SetupAlreadyCompletedError):
        await service.set_up(
            setup_token=holder, claimed_token=SecretStr(setup_token), credentials=credentials()
        )

    assert not holder.matches(setup_token)
    state = await service.state(issued.token)
    assert (state.setup_required, state.username) == (False, USERNAME)


async def test_setup_refuses_a_weak_password_and_keeps_the_token(tmp_path):
    service = build_service(tmp_path)
    holder = SetupTokenHolder()
    setup_token = await holder.issue()

    with pytest.raises(PasswordPolicyError):
        await service.set_up(
            setup_token=holder,
            claimed_token=SecretStr(setup_token),
            credentials=credentials(password="short"),
        )

    assert holder.matches(setup_token)
    assert (await service.state(None)).setup_required


async def test_sign_in_needs_the_right_username_and_password(tmp_path):
    service = build_service(tmp_path)
    with pytest.raises(AdminNotSetUpError):
        await service.sign_in(credentials())
    await set_up_admin(service)

    issued = await service.sign_in(credentials())

    assert (await service.authenticate(issued.token)).username == USERNAME
    with pytest.raises(InvalidCredentialsError):
        await service.sign_in(credentials(username="someone"))
    with pytest.raises(InvalidCredentialsError):
        await service.sign_in(credentials(password="wrong password here"))


async def test_a_session_asks_for_renewal_after_a_day(tmp_path):
    clock = MovableClock()
    real_now = clock.now
    clock.now = real_now - timedelta(hours=25)
    service = build_service(tmp_path, clock)
    session_token = await set_up_admin(service)
    assert not (await service.authenticate(session_token)).needs_renewal

    clock.now = real_now
    session = await service.authenticate(session_token)

    assert session.needs_renewal
    renewed = service.renew(session)
    assert not (await service.authenticate(renewed.token)).needs_renewal


async def test_an_unremembered_session_never_renews_and_ends_after_a_day(tmp_path):
    clock = MovableClock()
    real_now = clock.now
    clock.now = real_now - timedelta(hours=23)
    service = build_service(tmp_path, clock)
    recent_session_token = await set_up_admin(service, remember_device=False)
    clock.now = real_now - timedelta(hours=25)
    old_session_token = (await service.sign_in(credentials(remember_device=False))).token

    clock.now = real_now
    session = await service.authenticate(recent_session_token)

    assert not session.remember_device
    assert not session.needs_renewal
    with pytest.raises(SessionRejectedError):
        await service.authenticate(old_session_token)


async def test_a_password_change_keeps_the_mode_of_the_session(tmp_path):
    service = build_service(tmp_path)
    await set_up_admin(service)

    issued = await service.change_password(
        PasswordChange(current_password=SecretStr(PASSWORD), new_password=SecretStr(NEW_PASSWORD)),
        remember_device=False,
    )

    assert not issued.remember_device
    assert service.remember_device_days == 7


async def test_sign_out_rejects_every_older_session(tmp_path):
    service = build_service(tmp_path)
    session_token = await set_up_admin(service)

    await service.sign_out()

    with pytest.raises(SessionRejectedError):
        await service.authenticate(session_token)
    assert (await service.state(session_token)).username is None


async def test_a_password_change_keeps_the_new_session_and_rejects_the_old(tmp_path):
    service = build_service(tmp_path)
    old_session_token = await set_up_admin(service)

    with pytest.raises(WrongCurrentPasswordError):
        await service.change_password(
            PasswordChange(
                current_password=SecretStr("not the password"),
                new_password=SecretStr(NEW_PASSWORD),
            ),
            remember_device=True,
        )
    issued = await service.change_password(
        PasswordChange(current_password=SecretStr(PASSWORD), new_password=SecretStr(NEW_PASSWORD)),
        remember_device=True,
    )

    assert (await service.authenticate(issued.token)).username == USERNAME
    with pytest.raises(SessionRejectedError):
        await service.authenticate(old_session_token)
    await service.sign_in(credentials(password=NEW_PASSWORD))


async def test_a_reset_sets_the_password_and_signs_out_every_browser(tmp_path):
    service = build_service(tmp_path)
    with pytest.raises(AdminNotSetUpError):
        await service.reset_password(SecretStr(NEW_PASSWORD))
    session_token = await set_up_admin(service)

    username = await service.reset_password(SecretStr(NEW_PASSWORD))

    assert username == USERNAME
    with pytest.raises(SessionRejectedError):
        await service.authenticate(session_token)
    await service.sign_in(credentials(password=NEW_PASSWORD))


async def test_a_broken_store_never_reopens_setup(tmp_path):
    service = build_service(tmp_path)
    (tmp_path / DATABASE_FILE_NAME).unlink()
    (tmp_path / DATABASE_FILE_NAME).mkdir()

    with pytest.raises(AdminAccountStoreError):
        await service.state(None)
