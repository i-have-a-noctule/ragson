"""The sign-in of a ChatGPT subscription and the life of its session, against a stand-in for OpenAI.

Catches:
- a sign-in that a stranger forged, that belongs to another attempt or that is used twice
- a sign-in without plan usage, saved as if it worked
- a sign-in again with another account, which moves every experiment to that account
- parallel calls that use one refresh token twice, which ends the session at OpenAI
- a renewal in flight that writes the old session over a new sign-in
- a cancelled call that loses the only valid refresh token
- a short failure at OpenAI that reads as the end of the session, or an end that reads as a failure
- a short failure that refuses a token which still works
- a locked connection that a new sign-in can not repair, or that another account can take over
- a deleted connection whose session stays valid at OpenAI, or that OpenAI can keep from its delete
"""

import asyncio
from collections.abc import Callable
from datetime import timedelta
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from cryptography.fernet import Fernet
from pydantic import SecretStr

from ragson_sdk.language_models.errors import (
    LanguageModelRequestError,
    LanguageModelSignInExpiredError,
)
from ragson_server.application.chatgpt_plan.errors import UnknownSignInError
from ragson_server.application.chatgpt_plan.pending_sign_ins import PendingSignIns
from ragson_server.application.chatgpt_plan.schemas import SignInCallback, SignInOutcome
from ragson_server.application.chatgpt_plan.sessions import ChatGPTSessions
from ragson_server.application.chatgpt_plan.sign_in import ChatGPTSignIn
from ragson_server.application.providers.model_verification import ModelVerifier
from ragson_server.application.providers.openrouter_catalog import OpenRouterCatalogCache
from ragson_server.application.providers.service import ProviderConnectionService
from ragson_server.application.providers.vercel_ai_gateway_catalog import (
    VercelAIGatewayCatalogCache,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.chatgpt_plan.oauth_client import ChatGPTOAuthClient
from ragson_server.infrastructure.connections.errors import UnknownConnectionError
from ragson_server.infrastructure.connections.schemas import ConnectionFailureCause, ConnectionState
from ragson_server.infrastructure.connections.secret_cipher import SecretCipher
from ragson_server.infrastructure.connections.sqlite.connection_store import SQLiteConnectionStore
from ragson_server.infrastructure.local_models.local_model_manager import LocalModelManager
from ragson_testkit.chatgpt_account import ISSUED_CLIENT_ID, ChatGPTAccount
from ragson_testkit.wiremock import Lane

CONSOLE = "http://localhost:8080"
EXPIRED = 1
ALMOST_EXPIRED = 40
AN_HOUR = timedelta(hours=1)


@pytest.fixture
async def connections(tmp_path: Path, http_client: httpx.AsyncClient) -> ProviderConnectionService:
    return await connections_with_a_new_key(tmp_path, http_client)


async def connections_with_a_new_key(
    tmp_path: Path, http_client: httpx.AsyncClient
) -> ProviderConnectionService:
    store = SQLiteConnectionStore(database_path=tmp_path / "connections.sqlite3")
    await store.prepare()
    return ProviderConnectionService(
        settings=Settings(),
        store=store,
        cipher=SecretCipher([Fernet.generate_key()]),
        environment_connections=[],
        local_models=LocalModelManager(marker_directory=tmp_path),
        model_verifier=ModelVerifier(
            openrouter_catalog=OpenRouterCatalogCache(
                http_client=http_client,
                refresh_after=AN_HOUR,
                retry_after=AN_HOUR,
                timeout_seconds=1,
                enabled=False,
            ),
            vercel_ai_gateway_catalog=VercelAIGatewayCatalogCache(
                http_client=http_client,
                refresh_after=AN_HOUR,
                retry_after=AN_HOUR,
                timeout_seconds=1,
                enabled=False,
            ),
            subscription_catalogs={},
        ),
    )


@pytest.fixture
def oauth(http_client: httpx.AsyncClient, chatgpt_account: ChatGPTAccount) -> ChatGPTOAuthClient:
    return ChatGPTOAuthClient(
        http_client=http_client,
        host_id=lambda: "urn:uuid:test",
        auth_base=chatgpt_account.auth_base,
    )


@pytest.fixture
def sessions(connections: ProviderConnectionService, oauth: ChatGPTOAuthClient) -> ChatGPTSessions:
    return ChatGPTSessions(connections=connections, oauth=oauth)


@pytest.fixture
def sign_in(
    connections: ProviderConnectionService, sessions: ChatGPTSessions, oauth: ChatGPTOAuthClient
) -> ChatGPTSignIn:
    return ChatGPTSignIn(
        connections=connections, sessions=sessions, oauth=oauth, pending=PendingSignIns()
    )


def callback_from(query: dict[str, str]) -> SignInCallback:
    return SignInCallback(
        state=query["state"], code=SecretStr(query["code"]), client_id=query["client_id"]
    )


async def signed_in(
    sign_in: ChatGPTSignIn,
    account: ChatGPTAccount,
    *,
    connection_id: str | None = None,
    name: str = "first",
    subject: str = "user-1",
    expires_in: int = 3600,
) -> SignInOutcome:
    address = await sign_in.start(console_origin=CONSOLE, connection_id=connection_id)
    query = account.grant_sign_in(address, name=name, subject=subject, expires_in=expires_in)
    return await sign_in.finish(callback_from(query))


@pytest.fixture
async def connection_id(sign_in: ChatGPTSignIn, chatgpt_account: ChatGPTAccount) -> str:
    outcome = await signed_in(sign_in, chatgpt_account)
    return str(outcome.connection_id)


@pytest.fixture
async def expired_connection_id(sign_in: ChatGPTSignIn, chatgpt_account: ChatGPTAccount) -> str:
    outcome = await signed_in(sign_in, chatgpt_account, expires_in=EXPIRED)
    return str(outcome.connection_id)


async def token_of(sessions: ChatGPTSessions, connection_id: str) -> str:
    return (await sessions.access_token(connection_id)).get_secret_value()


async def test_a_sign_in_leaves_a_connection_named_by_its_account(
    sign_in: ChatGPTSignIn,
    connections: ProviderConnectionService,
    sessions: ChatGPTSessions,
    chatgpt_account: ChatGPTAccount,
):
    outcome = await signed_in(sign_in, chatgpt_account)

    (saved,) = [view for view in await connections.list_connections() if view.editable]
    assert outcome == SignInOutcome(
        console_origin=CONSOLE, connection_id=saved.connection_id, is_new_connection=True
    )
    assert saved.secret_hints == {"account": "user-1@example.com"}
    assert await token_of(sessions, saved.connection_id) == "first-access"


async def test_the_first_sign_in_asks_for_a_new_client_and_the_next_one_names_it(
    sign_in: ChatGPTSignIn, connection_id: str
):
    first = parse_qs(
        urlsplit(await sign_in.start(console_origin=CONSOLE, connection_id=None)).query
    )
    again = parse_qs(
        urlsplit(await sign_in.start(console_origin=CONSOLE, connection_id=connection_id)).query
    )

    assert first["client_id"] == ["dynamic_agent_client"]
    assert first["agent_name_hint"] == ["Ragson"]
    assert first["redirect_uri"] == ["http://127.0.0.1:8080/auth/callback"]
    assert first["code_challenge_method"] == ["S256"]
    assert again["client_id"] == [ISSUED_CLIENT_ID]
    assert "id_token_hint" in again
    assert "agent_name_hint" not in again


async def test_a_state_works_once(sign_in: ChatGPTSignIn, chatgpt_account: ChatGPTAccount):
    address = await sign_in.start(console_origin=CONSOLE, connection_id=None)
    callback = callback_from(chatgpt_account.grant_sign_in(address))
    await sign_in.finish(callback)

    with pytest.raises(UnknownSignInError):
        await sign_in.finish(callback)


@pytest.mark.parametrize(
    "forgery",
    [
        pytest.param({"nonce": "of another sign-in"}, id="nonce"),
        pytest.param({"aud": "another client"}, id="audience"),
        pytest.param({"iss": "https://evil.example"}, id="issuer"),
        pytest.param({"exp": 1_000_000_000}, id="expiry"),
        pytest.param({"signed_by_another_key": True}, id="signature"),
    ],
)
async def test_a_forged_identity_saves_nothing(
    sign_in: ChatGPTSignIn,
    connections: ProviderConnectionService,
    chatgpt_account: ChatGPTAccount,
    forgery: dict[str, Any],
):
    address = await sign_in.start(console_origin=CONSOLE, connection_id=None)
    query = chatgpt_account.grant_sign_in(address, **forgery)

    outcome = await sign_in.finish(callback_from(query))

    assert outcome.failure == "failed"
    assert [view for view in await connections.list_connections() if view.editable] == []


@pytest.mark.parametrize(
    ("change", "failure"),
    [
        pytest.param({"error": "access_denied"}, "declined", id="declined"),
        pytest.param({"error": "server_error"}, "failed", id="error"),
        pytest.param({"issuer": "https://evil.example"}, "failed", id="another issuer"),
        pytest.param({"client_id": None}, "failed", id="no client"),
        pytest.param({"code": None}, "failed", id="no code"),
    ],
)
async def test_a_return_that_is_not_a_grant_says_why(
    sign_in: ChatGPTSignIn,
    chatgpt_account: ChatGPTAccount,
    change: dict[str, str | None],
    failure: str,
):
    address = await sign_in.start(console_origin=CONSOLE, connection_id=None)
    callback = callback_from(chatgpt_account.grant_sign_in(address))

    outcome = await sign_in.finish(callback.model_copy(update=change))

    assert outcome.failure == failure


async def test_a_sign_in_without_plan_usage_saves_nothing(
    sign_in: ChatGPTSignIn,
    connections: ProviderConnectionService,
    chatgpt_account: ChatGPTAccount,
):
    address = await sign_in.start(console_origin=CONSOLE, connection_id=None)
    query = chatgpt_account.grant_sign_in(address, scope="openid email")

    outcome = await sign_in.finish(callback_from(query))

    assert outcome.failure == "plan_usage_missing"
    assert [view for view in await connections.list_connections() if view.editable] == []


async def test_a_sign_in_again_with_another_account_changes_nothing(
    sign_in: ChatGPTSignIn,
    sessions: ChatGPTSessions,
    chatgpt_account: ChatGPTAccount,
    connection_id: str,
):
    outcome = await signed_in(
        sign_in, chatgpt_account, connection_id=connection_id, name="other", subject="user-2"
    )

    assert outcome.failure == "wrong_account"
    assert await token_of(sessions, connection_id) == "first-access"


async def test_a_sign_in_again_keeps_the_connection_and_its_revision(
    sign_in: ChatGPTSignIn,
    connections: ProviderConnectionService,
    sessions: ChatGPTSessions,
    chatgpt_account: ChatGPTAccount,
    connection_id: str,
):
    revision = await connections.revision_of(connection_id)

    outcome = await signed_in(sign_in, chatgpt_account, connection_id=connection_id, name="second")

    assert (outcome.connection_id, outcome.is_new_connection) == (connection_id, False)
    assert await connections.revision_of(connection_id) == revision
    assert await token_of(sessions, connection_id) == "second-access"


async def test_parallel_calls_with_an_expired_token_send_one_renewal(
    sessions: ChatGPTSessions, chatgpt_account: ChatGPTAccount, expired_connection_id: str
):
    chatgpt_account.grant_renewal("second")

    tokens = await asyncio.gather(
        *(token_of(sessions, expired_connection_id) for _call in range(8))
    )

    assert set(tokens) == {"second-access"}
    assert chatgpt_account.sent_refresh_tokens() == ["first-refresh"]


async def test_a_renewal_uses_the_refresh_token_of_the_last_one(
    sessions: ChatGPTSessions, chatgpt_account: ChatGPTAccount, connection_id: str
):
    chatgpt_account.grant_renewal("second")
    chatgpt_account.grant_renewal("third")

    second = await sessions.renewed_access_token(connection_id, rejected=SecretStr("first-access"))
    third = await sessions.renewed_access_token(connection_id, rejected=second)

    assert third.get_secret_value() == "third-access"
    assert chatgpt_account.sent_refresh_tokens() == ["first-refresh", "second-refresh"]


async def test_a_cancelled_call_keeps_the_renewed_session(
    sessions: ChatGPTSessions,
    chatgpt_account: ChatGPTAccount,
    lane: Lane,
    expired_connection_id: str,
):
    chatgpt_account.grant_renewal("second", delay_seconds=0.5)
    call = asyncio.create_task(sessions.access_token(expired_connection_id))
    # The sign-in sent the first request to this route.
    await lane.wait_for_requests("oauth/token", 2)

    call.cancel()
    await asyncio.wait([call])

    assert call.cancelled()
    assert await token_of(sessions, expired_connection_id) == "second-access"


async def test_a_new_sign_in_survives_a_renewal_in_flight(
    sign_in: ChatGPTSignIn,
    sessions: ChatGPTSessions,
    chatgpt_account: ChatGPTAccount,
    lane: Lane,
    expired_connection_id: str,
):
    chatgpt_account.grant_renewal("renewed", delay_seconds=1)
    renewal = asyncio.create_task(sessions.access_token(expired_connection_id))
    await lane.wait_for_requests("oauth/token", 2)

    await signed_in(sign_in, chatgpt_account, connection_id=expired_connection_id, name="new")
    await renewal

    assert await token_of(sessions, expired_connection_id) == "new-access"


@pytest.mark.parametrize("code", ["invalid_grant", "refresh_token_reused"])
async def test_an_ended_session_shows_on_the_connection(
    sessions: ChatGPTSessions,
    connections: ProviderConnectionService,
    chatgpt_account: ChatGPTAccount,
    expired_connection_id: str,
    code: str,
):
    chatgpt_account.refuse_renewal(code)

    with pytest.raises(LanguageModelSignInExpiredError):
        await sessions.access_token(expired_connection_id)

    status = await connections.connection_status(expired_connection_id)
    assert status.state is ConnectionState.FAILING
    assert status.checks[0].failure_cause is ConnectionFailureCause.SIGN_IN_EXPIRED


@pytest.mark.parametrize(
    "fail",
    [
        pytest.param(lambda lane: lane.drop_next("oauth/token"), id="lost connection"),
        pytest.param(lambda lane: lane.fail_once("oauth/token", status=503), id="server error"),
        pytest.param(lambda lane: lane.answer_next("oauth/token", {}), id="unreadable"),
    ],
)
async def test_a_short_failure_keeps_the_session_and_the_status(
    sessions: ChatGPTSessions,
    connections: ProviderConnectionService,
    chatgpt_account: ChatGPTAccount,
    lane: Lane,
    expired_connection_id: str,
    fail: Callable[[Lane], None],
):
    fail(lane)
    with pytest.raises(LanguageModelRequestError):
        await sessions.access_token(expired_connection_id)
    status = await connections.connection_status(expired_connection_id)
    chatgpt_account.grant_renewal("second")

    assert status.state is ConnectionState.UNVERIFIED
    assert await token_of(sessions, expired_connection_id) == "second-access"


async def test_a_short_failure_keeps_a_token_that_still_works(
    sign_in: ChatGPTSignIn, sessions: ChatGPTSessions, chatgpt_account: ChatGPTAccount, lane: Lane
):
    outcome = await signed_in(sign_in, chatgpt_account, expires_in=ALMOST_EXPIRED)
    lane.fail_once("oauth/token", status=503)

    assert await token_of(sessions, str(outcome.connection_id)) == "first-access"


@pytest.mark.parametrize(("subject", "failure"), [("user-1", None), ("user-2", "wrong_account")])
async def test_only_its_own_account_repairs_a_connection_after_the_key_is_lost(
    tmp_path: Path,
    http_client: httpx.AsyncClient,
    oauth: ChatGPTOAuthClient,
    chatgpt_account: ChatGPTAccount,
    connection_id: str,
    subject: str,
    failure: str | None,
):
    connections = await connections_with_a_new_key(tmp_path, http_client)
    sign_in = ChatGPTSignIn(
        connections=connections,
        sessions=ChatGPTSessions(connections=connections, oauth=oauth),
        oauth=oauth,
        pending=PendingSignIns(),
    )

    outcome = await signed_in(
        sign_in, chatgpt_account, connection_id=connection_id, name="second", subject=subject
    )

    assert (outcome.connection_id, outcome.failure) == (connection_id, failure)


async def test_a_deleted_connection_revokes_its_session(
    sessions: ChatGPTSessions,
    connections: ProviderConnectionService,
    chatgpt_account: ChatGPTAccount,
    lane: Lane,
    connection_id: str,
):
    lane.answer_next("oauth/revoke", {})

    await connections.delete_connection(connection_id)

    assert chatgpt_account.revoked_tokens() == ["first-refresh"]


async def test_a_connection_is_deleted_while_openai_does_not_answer(
    sessions: ChatGPTSessions,
    connections: ProviderConnectionService,
    lane: Lane,
    connection_id: str,
):
    lane.drop_next("oauth/revoke")

    await connections.delete_connection(connection_id)

    with pytest.raises(UnknownConnectionError):
        await connections.get_connection(connection_id)
