import asyncio
from datetime import timedelta

import pytest
from pydantic import SecretStr

from ragson_server import admin_cli
from ragson_server.application.auth.schemas import AdminCredentials
from ragson_server.application.auth.service import AdminAuthService
from ragson_server.application.auth.setup_token import SetupTokenHolder
from ragson_server.infrastructure.auth.password_hasher import BcryptPasswordHasher
from ragson_server.infrastructure.auth.session_tokens import SessionTokenCodec
from tests.conftest import prepared_admin_account_store

FAST_BCRYPT_COST = 4
PASSWORD = "correct horse battery"
NEW_PASSWORD = "staple battery horse"
USERNAME = "bryan"
SIGNING_KEY = b"k" * 32


@pytest.fixture
def auth_service(tmp_path, monkeypatch) -> AdminAuthService:
    store = prepared_admin_account_store(tmp_path / "providers.sqlite3")
    service = AdminAuthService(
        store=store,
        hasher=BcryptPasswordHasher(cost=FAST_BCRYPT_COST),
        tokens=SessionTokenCodec(
            signing_key=SIGNING_KEY,
            remembered_lifetime=timedelta(days=7),
            unremembered_lifetime=timedelta(hours=24),
        ),
    )
    monkeypatch.setattr(admin_cli, "get_admin_auth_service", lambda: service)
    monkeypatch.setattr(admin_cli, "get_admin_account_store", lambda: store)
    return service


def answer_prompts(monkeypatch, *answers: str) -> None:
    remaining_answers = iter(answers)
    monkeypatch.setattr(admin_cli.getpass, "getpass", lambda _prompt: next(remaining_answers))


async def set_up_admin(service: AdminAuthService) -> str:
    holder = SetupTokenHolder()
    setup_token = await holder.issue()
    return (
        await service.set_up(
            setup_token=holder,
            claimed_token=SecretStr(setup_token),
            credentials=AdminCredentials(
                username=USERNAME, password=SecretStr(PASSWORD), remember_device=True
            ),
        )
    ).token


async def test_the_reset_sets_the_password_and_signs_out_every_browser(
    auth_service, monkeypatch, capsys
):
    old_session_token = await set_up_admin(auth_service)
    answer_prompts(monkeypatch, NEW_PASSWORD, NEW_PASSWORD)

    exit_code = await asyncio.to_thread(admin_cli.main, ["reset-password"])

    assert exit_code == 0
    assert f'Password changed for "{USERNAME}"' in capsys.readouterr().out
    assert (await auth_service.state(old_session_token)).username is None
    await auth_service.sign_in(
        AdminCredentials(username=USERNAME, password=SecretStr(NEW_PASSWORD), remember_device=True)
    )


@pytest.mark.parametrize(
    ("answers", "message"),
    [
        ((NEW_PASSWORD, "something else"), "The passwords do not match"),
        (("short", "short"), "The password must have at least 12 characters"),
    ],
)
async def test_a_failed_reset_prints_one_line_and_changes_nothing(
    auth_service, monkeypatch, capsys, answers, message
):
    session_token = await set_up_admin(auth_service)
    answer_prompts(monkeypatch, *answers)

    exit_code = await asyncio.to_thread(admin_cli.main, ["reset-password"])

    assert exit_code == 1
    assert message in capsys.readouterr().err
    assert (await auth_service.state(session_token)).username == USERNAME


def test_the_reset_needs_an_admin(auth_service, monkeypatch, capsys):
    answer_prompts(monkeypatch, NEW_PASSWORD, NEW_PASSWORD)

    exit_code = admin_cli.main(["reset-password"])

    assert exit_code == 1
    assert "No admin exists yet" in capsys.readouterr().err
