"""The admin account and the routes that it protects.

Catches:
- a new route that answers a visitor with no session
- a setup link that works twice, or an admin that a stranger creates
- a session that still works after the admin signs out or changes the password
- a page of another site that changes data with the cookie of the admin
"""

import re
from collections.abc import Callable, Iterator

import httpx
import pytest

from ragson_testkit.server import RunningServer

PASSWORD = "correct horse battery staple"
NEW_PASSWORD = "another horse battery staple"


@pytest.fixture
def server(start_server: Callable[..., RunningServer]) -> RunningServer:
    return start_server({})


@pytest.fixture
def new_browser(server: RunningServer) -> Iterator[Callable[[], httpx.Client]]:
    """A client with its own cookies and no admin token."""
    browsers: list[httpx.Client] = []

    def open_browser() -> httpx.Client:
        browsers.append(httpx.Client(base_url=server.base_url))
        return browsers[-1]

    yield open_browser
    for browser in browsers:
        browser.close()


def set_up(browser: httpx.Client, token: str) -> httpx.Response:
    return browser.post(
        "/auth/setup", json={"setup_token": token, "username": "admin", "password": PASSWORD}
    )


def sign_in(browser: httpx.Client, password: str) -> int:
    return browser.post(
        "/auth/sign-in", json={"username": "admin", "password": password}
    ).status_code


def routes_that_answer_without_a_session(server: RunningServer, visitor: httpx.Client) -> list[str]:
    schema = server.client.get("/openapi.json").json()
    return [
        f"{method.upper()} {path}"
        for path, operations in schema["paths"].items()
        for method in operations
        if visitor.request(method, re.sub(r"\{\w+\}", "unknown", path)).status_code != 401
    ]


def test_every_route_needs_a_session_except_the_health_and_the_sign_ins(
    running_server: RunningServer,
):
    with httpx.Client(base_url=running_server.base_url) as visitor:
        open_routes = routes_that_answer_without_a_session(running_server, visitor)

    assert sorted(open_routes) == [
        "GET /auth/session",
        "GET /health",
        # OpenAI sends the browser here, and a one-time state proves the request.
        "GET /providers/chatgpt-plan/callback",
        "POST /auth/setup",
        "POST /auth/sign-in",
    ]


def test_the_setup_link_creates_one_admin_and_then_stops(
    server: RunningServer, new_browser: Callable[[], httpx.Client]
):
    token = server.setup_token
    admin = new_browser()

    guessed = set_up(new_browser(), "0" * 32)
    created = set_up(admin, token)
    repeated = set_up(new_browser(), token)

    assert (guessed.status_code, created.status_code, repeated.status_code) == (403, 201, 409)
    assert admin.get("/experiments").status_code == 200
    assert "httponly" in created.headers["set-cookie"].lower()


def test_a_sign_out_ends_the_session_in_every_browser(
    server: RunningServer, new_browser: Callable[[], httpx.Client]
):
    first, second = new_browser(), new_browser()
    set_up(first, server.setup_token)
    assert sign_in(second, "a wrong password") == 401
    assert sign_in(second, PASSWORD) == 200

    first.post("/auth/sign-out").raise_for_status()

    assert second.get("/experiments").status_code == 401


def test_a_new_password_ends_the_other_sessions_and_the_old_password(
    server: RunningServer, new_browser: Callable[[], httpx.Client]
):
    admin, other = new_browser(), new_browser()
    set_up(admin, server.setup_token)
    sign_in(other, PASSWORD)

    admin.put(
        "/auth/password", json={"current_password": PASSWORD, "new_password": NEW_PASSWORD}
    ).raise_for_status()

    assert admin.get("/experiments").status_code == 200
    assert other.get("/experiments").status_code == 401
    assert (sign_in(other, PASSWORD), sign_in(other, NEW_PASSWORD)) == (401, 200)


def test_another_site_can_not_write_with_the_cookie_of_the_admin(
    server: RunningServer, new_browser: Callable[[], httpx.Client]
):
    admin = new_browser()
    set_up(admin, server.setup_token)

    forged = admin.post(
        "/testsets",
        json={"name": "Forged", "knowledge_base_ids": [], "cases": []},
        headers={"Origin": "https://evil.example", "Sec-Fetch-Site": "cross-site"},
    )

    assert forged.status_code == 403
    assert "Forged" not in admin.get("/testsets").text
