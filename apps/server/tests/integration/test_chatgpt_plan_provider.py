"""A ChatGPT subscription on the real server, from the sign-in to an answer.

Catches:
- a sign-in that starts at an address where OpenAI can not return
- a return that ends on another screen than the one that started it, or that hides why it failed
- a plan connection that a form creates without a sign-in, so it can never answer
- a model list with models that the plan does not have, or with no price
- a contender on a plan that sends a refused option, or whose cost reads as money that was paid
- a code, a token or a sign-in address in the log or in a response
- a renewed session that a restart loses
"""

from collections.abc import Callable
from typing import Any

import httpx
import pytest

from ragson_testkit.chatgpt_account import CALLBACK, CONSOLE, SIGN_IN, ChatGPTAccount
from ragson_testkit.server import RunningServer
from ragson_testkit.wiremock import Lane

PLAN_MODEL = "gpt-5.4-mini"


@pytest.fixture
def server(
    start_server: Callable[..., RunningServer], chatgpt_account: ChatGPTAccount
) -> RunningServer:
    return start_server(chatgpt_account.settings)


def started_sign_in(server: RunningServer, connection_id: str | None = None) -> str:
    started = server.client.post(
        SIGN_IN, json={"connection_id": connection_id}, headers={"Origin": CONSOLE}
    )
    return str(started.raise_for_status().json()["authorize_url"])


def returned(server: RunningServer, query: dict[str, str]) -> httpx.Response:
    """The browser comes back without the session of the console."""
    return httpx.get(f"{server.base_url}{CALLBACK}", params=query, follow_redirects=False)


@pytest.fixture
def connection_id(server: RunningServer, chatgpt_account: ChatGPTAccount) -> str:
    return chatgpt_account.connect_to(server)


def test_a_sign_in_returns_to_the_setup_with_its_new_connection(
    server: RunningServer, chatgpt_account: ChatGPTAccount
):
    response = returned(server, chatgpt_account.grant_sign_in(started_sign_in(server)))

    (saved,) = [
        connection
        for connection in server.client.get("/providers/connections").json()
        if connection["provider_type"] == "chatgpt_plan"
    ]
    assert response.status_code == 303
    assert response.headers["Location"] == (
        f"{CONSOLE}/providers/connections/new"
        f"?providerType=chatgpt_plan&connectionId={saved['connection_id']}"
    )
    assert saved["secret_hints"] == {"account": "user-1@example.com"}


def test_a_sign_in_again_returns_to_its_connection(
    server: RunningServer, chatgpt_account: ChatGPTAccount, connection_id: str
):
    address = started_sign_in(server, connection_id)
    response = returned(server, chatgpt_account.grant_sign_in(address, name="second"))

    assert response.headers["Location"] == f"{CONSOLE}/providers/connections/{connection_id}"


def test_a_failed_sign_in_says_why_on_the_screen_that_started_it(
    server: RunningServer, chatgpt_account: ChatGPTAccount, connection_id: str
):
    declined = returned(
        server,
        {**chatgpt_account.grant_sign_in(started_sign_in(server)), "error": "access_denied"},
    )
    address = started_sign_in(server, connection_id)
    declined_again = returned(
        server, {**chatgpt_account.grant_sign_in(address), "error": "access_denied"}
    )
    unknown = returned(server, {"state": "of nobody", "code": "stolen"})

    assert declined.headers["Location"] == (
        f"{CONSOLE}/providers/connections/new?providerType=chatgpt_plan&signInError=declined"
    )
    assert declined_again.headers["Location"] == (
        f"{CONSOLE}/providers/connections/{connection_id}?signInError=declined"
    )
    assert unknown.status_code == 400
    assert unknown.text == "This sign-in is no longer valid. Start it again in Ragson."


@pytest.mark.parametrize("origin", ["https://ragson.example", "http://localhost:9999", ""])
def test_a_sign_in_starts_only_at_a_console_of_this_machine(
    start_server: Callable[..., RunningServer], chatgpt_account: ChatGPTAccount, origin: str
):
    server = start_server(
        {
            **chatgpt_account.settings,
            "TRUSTED_ORIGINS": '["http://localhost:5174", "https://ragson.example"]',
        }
    )

    refused = server.client.post(SIGN_IN, json={}, headers={"Origin": origin})

    assert refused.status_code == 409
    assert "localhost" in refused.json()["detail"]


def test_a_form_can_not_create_a_plan_connection(running_server: RunningServer):
    refused = running_server.client.post(
        "/providers/connections",
        json={
            "provider_type": "chatgpt_plan",
            "display_name": "My plan",
            "enabled_capabilities": ["llm"],
        },
    )

    assert refused.status_code == 422
    assert "sign in" in refused.json()["detail"]


def test_the_model_list_holds_the_models_of_the_account_with_their_api_price(
    server: RunningServer, connection_id: str
):
    listed = server.client.get(
        f"/providers/connections/{connection_id}/models", params={"capability": "llm"}
    )

    models = {option["model"]: option for option in listed.raise_for_status().json()}
    assert list(models) == ["gpt-5.5", "gpt-5.4-mini"]
    assert models[PLAN_MODEL]["input_cost_per_million_tokens"] > 0
    assert models[PLAN_MODEL]["supports_tool_calling"] is True


def test_a_plan_answers_after_a_restart_and_its_cost_is_an_estimate(
    server: RunningServer,
    lane: Lane,
    chatgpt_account: ChatGPTAccount,
    connection_id: str,
    unique_name: Callable[[str], str],
):
    knowledge_base_id = unique_name("refunds")
    server.publish_documents(knowledge_base_id, {"refunds.md": "A refund takes five days."})
    server.build_index(knowledge_base_id, replace_default=True)
    lane.fail_once("chatgpt/responses", status=401)
    chatgpt_account.grant_renewal("second")
    plan: dict[str, Any] = {"llm": {"connection_id": connection_id, "model": PLAN_MODEL}}

    server.ask(knowledge_base_id, providers=plan).raise_for_status()
    server.restart()
    answer = server.ask(knowledge_base_id, providers=plan).raise_for_status().json()

    last_call = lane.requests_to("chatgpt/responses")[-1]
    assert last_call.headers["Authorization"] == "Bearer second-access"
    assert answer["answer"] == "Refunds take five days [policies/refunds.md]."
    assert answer["token_usage"]["cost_is_estimated"] is True


def test_no_log_line_and_no_response_shows_the_sign_in(
    server: RunningServer, chatgpt_account: ChatGPTAccount, connection_id: str
):
    address = started_sign_in(server, connection_id)
    query = chatgpt_account.grant_sign_in(address, name="second")
    response = returned(server, query)
    listed = server.client.get("/providers/connections")
    server.stop()

    shown = "\n".join([server.log, listed.text, response.text])
    assert CALLBACK in shown
    assert [
        secret
        for secret in (query["code"], query["state"], "second-access", "second-refresh")
        if secret in shown
    ] == []
