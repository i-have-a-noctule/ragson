from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path

from fastapi.testclient import TestClient

from ragson_server.api.auth.cookies import SESSION_COOKIE_NAME
from ragson_server.api.auth.dependencies import require_admin
from ragson_server.application.auth.service import AdminAuthService, utc_now
from ragson_server.application.auth.setup_token import SetupTokenHolder
from ragson_server.application.jobs.registry import JobRegistry
from ragson_server.composition import (
    get_admin_auth_service,
    get_admin_setup,
    get_experiments_registry,
    get_settings,
)
from ragson_server.infrastructure.auth.password_hasher import BcryptPasswordHasher
from ragson_server.infrastructure.auth.session_tokens import SessionTokenCodec
from ragson_server.main import create_app
from tests.conftest import (
    build_harness,
    install_app_overrides,
    prepared_admin_account_store,
    run_to_completion,
)

FAST_BCRYPT_COST = 4
PASSWORD = "correct horse battery"
NEW_PASSWORD = "staple battery horse"
CROSS_SITE_HEADERS = {"Sec-Fetch-Site": "cross-site"}
SAME_ORIGIN_HEADERS = {"Sec-Fetch-Site": "same-origin"}
ADMIN_TOKEN = "script-admin-token"
USERNAME = "bryan"
SIGNING_KEY = b"k" * 32


class AuthClient:
    def __init__(
        self,
        tmp_path,
        *,
        clock: Callable[[], datetime] = utc_now,
        setup_token_file: Path | None = None,
    ) -> None:
        harness = build_harness(tmp_path / "kbs", admin_api_token=ADMIN_TOKEN)
        self.setup_token_holder = SetupTokenHolder(token_file=setup_token_file)
        self.setup_token = run_to_completion(self.setup_token_holder.issue())
        auth = AdminAuthService(
            store=prepared_admin_account_store(tmp_path / "providers.sqlite3"),
            hasher=BcryptPasswordHasher(cost=FAST_BCRYPT_COST),
            tokens=SessionTokenCodec(
                signing_key=SIGNING_KEY,
                remembered_lifetime=timedelta(days=7),
                unremembered_lifetime=timedelta(hours=24),
            ),
            clock=clock,
        )
        app = create_app()
        app.dependency_overrides[get_settings] = lambda: harness.settings
        install_app_overrides(app, harness)
        del app.dependency_overrides[require_admin]
        app.dependency_overrides[get_admin_auth_service] = lambda: auth
        app.dependency_overrides[get_admin_setup] = lambda: self.setup_token_holder
        experiments_registry = JobRegistry()
        app.dependency_overrides[get_experiments_registry] = lambda: experiments_registry
        self.client = TestClient(app)

    def set_up(self) -> None:
        response = self.client.post(
            "/auth/setup",
            json={"setup_token": self.setup_token, "username": USERNAME, "password": PASSWORD},
        )
        assert response.status_code == 201, response.text


def test_the_session_route_is_public_and_reports_the_first_run(tmp_path):
    auth_client = AuthClient(tmp_path)

    response = auth_client.client.get("/auth/session")

    assert response.status_code == 200
    assert response.json() == {
        "setup_required": True,
        "signed_in": False,
        "username": None,
        "remember_device_days": 7,
    }


def test_setup_needs_the_token_and_signs_the_admin_in(tmp_path):
    auth_client = AuthClient(tmp_path)

    wrong_token = auth_client.client.post(
        "/auth/setup", json={"setup_token": "wrong", "username": USERNAME, "password": PASSWORD}
    )
    weak_password = auth_client.client.post(
        "/auth/setup",
        json={"setup_token": auth_client.setup_token, "username": USERNAME, "password": "short"},
    )
    created = auth_client.client.post(
        "/auth/setup",
        json={"setup_token": auth_client.setup_token, "username": USERNAME, "password": PASSWORD},
    )
    repeated = auth_client.client.post(
        "/auth/setup",
        json={"setup_token": auth_client.setup_token, "username": USERNAME, "password": PASSWORD},
    )

    assert (wrong_token.status_code, weak_password.status_code) == (403, 422)
    assert created.status_code == 201
    set_cookie = created.headers["set-cookie"]
    assert f"{SESSION_COOKIE_NAME}=" in set_cookie
    assert "HttpOnly" in set_cookie
    assert "Path=/" in set_cookie
    assert "SameSite=lax" in set_cookie
    assert repeated.status_code == 409
    assert auth_client.client.get("/auth/session").json() == {
        "setup_required": False,
        "signed_in": True,
        "username": USERNAME,
        "remember_device_days": 7,
    }


async def test_the_setup_token_file_holds_the_token_until_the_admin_exists(tmp_path):
    token_file = tmp_path / "auth" / "setup-token"
    auth_client = AuthClient(tmp_path, setup_token_file=token_file)

    written_token = token_file.read_text()
    file_mode = token_file.stat().st_mode & 0o777
    auth_client.set_up()

    assert written_token == auth_client.setup_token
    assert file_mode == 0o600
    assert not token_file.exists()


async def test_the_setup_token_file_is_only_a_copy(tmp_path):
    token_file = tmp_path / "setup-token"
    holder = SetupTokenHolder(token_file=token_file)
    issued_token = await holder.issue()
    token_file.write_text("forged")

    assert not holder.matches("forged")
    assert holder.matches(issued_token)


async def test_a_setup_token_file_that_cannot_be_written_keeps_the_token(tmp_path):
    blocked_parent = tmp_path / "blocked"
    blocked_parent.write_text("a file, not a folder")
    holder = SetupTokenHolder(token_file=blocked_parent / "setup-token")

    issued_token = await holder.issue()

    assert holder.matches(issued_token)


async def test_sign_in_sets_the_cookie_only_for_the_right_password(tmp_path):
    auth_client = AuthClient(tmp_path)
    not_set_up = auth_client.client.post(
        "/auth/sign-in", json={"username": USERNAME, "password": PASSWORD}
    )
    auth_client.set_up()
    auth_client.client.cookies.clear()

    wrong = auth_client.client.post(
        "/auth/sign-in", json={"username": USERNAME, "password": "wrong password here"}
    )
    right = auth_client.client.post(
        "/auth/sign-in", json={"username": USERNAME, "password": PASSWORD}
    )

    assert not_set_up.status_code == 409
    assert wrong.status_code == 401
    assert "set-cookie" not in wrong.headers
    assert right.status_code == 200
    assert right.json()["signed_in"] is True
    assert "Max-Age=" in right.headers["set-cookie"]
    assert "expires=" in right.headers["set-cookie"]


async def test_an_unremembered_sign_in_sets_a_browser_session_cookie(tmp_path):
    auth_client = AuthClient(tmp_path)
    auth_client.set_up()
    auth_client.client.cookies.clear()

    response = auth_client.client.post(
        "/auth/sign-in",
        json={"username": USERNAME, "password": PASSWORD, "remember_device": False},
    )

    assert response.status_code == 200
    set_cookie = response.headers["set-cookie"]
    assert f"{SESSION_COOKIE_NAME}=" in set_cookie
    assert "Max-Age=" not in set_cookie
    assert "expires=" not in set_cookie


def test_a_validation_error_never_echoes_the_password(tmp_path):
    auth_client = AuthClient(tmp_path)

    response = auth_client.client.post("/auth/sign-in", json={"password": "visible secret"})

    assert response.status_code == 422
    assert "visible secret" not in response.text


async def test_auth_writes_refuse_a_cross_site_request(tmp_path):
    auth_client = AuthClient(tmp_path)
    auth_client.set_up()

    response = auth_client.client.post(
        "/auth/sign-in",
        json={"username": USERNAME, "password": PASSWORD},
        headers=CROSS_SITE_HEADERS,
    )
    untrusted_origin = auth_client.client.post(
        "/auth/sign-in",
        json={"username": USERNAME, "password": PASSWORD},
        headers={"Origin": "http://evil.example"},
    )

    assert (response.status_code, untrusted_origin.status_code) == (403, 403)


async def test_a_password_change_keeps_this_browser_and_signs_out_the_others(tmp_path):
    auth_client = AuthClient(tmp_path)
    auth_client.set_up()
    other_browser_cookie = auth_client.client.cookies[SESSION_COOKIE_NAME]

    wrong_current = auth_client.client.put(
        "/auth/password",
        json={"current_password": "not the password", "new_password": NEW_PASSWORD},
    )
    changed = auth_client.client.put(
        "/auth/password", json={"current_password": PASSWORD, "new_password": NEW_PASSWORD}
    )
    this_browser = auth_client.client.get("/auth/session").json()
    auth_client.client.cookies.clear()
    auth_client.client.cookies.set(SESSION_COOKIE_NAME, other_browser_cookie)
    other_browser = auth_client.client.get("/auth/session").json()

    assert wrong_current.status_code == 403
    assert changed.status_code == 200
    assert this_browser["signed_in"] is True
    assert other_browser["signed_in"] is False


async def test_sign_out_clears_the_cookie_and_needs_a_session(tmp_path):
    auth_client = AuthClient(tmp_path)
    auth_client.set_up()
    signed_in_cookie = auth_client.client.cookies[SESSION_COOKIE_NAME]

    signed_out = auth_client.client.post("/auth/sign-out")
    auth_client.client.cookies.clear()
    auth_client.client.cookies.set(SESSION_COOKIE_NAME, signed_in_cookie)
    replayed = auth_client.client.get("/auth/session").json()
    auth_client.client.cookies.clear()
    without_session = auth_client.client.post("/auth/sign-out")

    assert signed_out.status_code == 204
    assert f'{SESSION_COOKIE_NAME}=""' in signed_out.headers["set-cookie"]
    assert replayed["signed_in"] is False
    assert without_session.status_code == 401


async def test_console_routes_need_a_session_but_health_and_auth_stay_public(tmp_path):
    auth_client = AuthClient(tmp_path)

    anonymous = auth_client.client.get("/experiments")
    auth_client.set_up()
    signed_in = auth_client.client.get("/experiments")

    assert anonymous.status_code == 401
    assert signed_in.status_code == 200
    assert auth_client.client.get("/auth/session").status_code == 200
    auth_client.client.cookies.clear()
    unguarded_health = TestClient(auth_client.client.app, raise_server_exceptions=False)
    assert unguarded_health.get("/health").status_code != 401


def test_the_admin_token_still_works_for_scripts(tmp_path):
    auth_client = AuthClient(tmp_path)

    with_token = auth_client.client.get(
        "/experiments", headers={"Authorization": f"Bearer {ADMIN_TOKEN}"}
    )
    wrong_token = auth_client.client.get(
        "/experiments", headers={"Authorization": "Bearer not-the-token"}
    )

    assert with_token.status_code == 200
    assert wrong_token.status_code == 401
    assert wrong_token.headers["www-authenticate"] == "Bearer"


async def test_a_cookie_session_cannot_write_from_another_site(tmp_path):
    auth_client = AuthClient(tmp_path)
    auth_client.set_up()

    cross_site = auth_client.client.post(
        "/infrastructure/connections/batch-delete",
        json={"connection_ids": ["usr_missing"]},
        headers=CROSS_SITE_HEADERS,
    )
    same_origin = auth_client.client.post(
        "/infrastructure/connections/batch-delete",
        json={"connection_ids": ["usr_missing"]},
        headers=SAME_ORIGIN_HEADERS,
    )
    cross_site_read = auth_client.client.get("/experiments", headers=CROSS_SITE_HEADERS)

    assert cross_site.status_code == 403
    assert same_origin.status_code == 200
    assert cross_site_read.status_code == 200


async def test_a_day_old_session_gets_a_renewed_cookie(tmp_path):
    clock_time = {"now": datetime.now(UTC) - timedelta(hours=25)}
    auth_client = AuthClient(tmp_path, clock=lambda: clock_time["now"])
    auth_client.set_up()
    clock_time["now"] = datetime.now(UTC)

    renewed = auth_client.client.get("/experiments")
    fresh = auth_client.client.get("/experiments")

    assert renewed.status_code == 200
    assert f"{SESSION_COOKIE_NAME}=" in renewed.headers["set-cookie"]
    assert "set-cookie" not in fresh.headers
