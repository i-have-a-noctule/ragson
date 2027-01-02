"""The public model lists of OpenCode Go and Ollama Cloud, over real HTTP.

Catches:
- a judge or an embedding model that shows as a chat model
- one model with an odd price or a new type that hides every model of the plan
- a price that is half of the real one, because the list doubles it from a date on
- a wrong key that passes the check of the connection, because the list is public
- a check of a key that sends a paid call
"""

import httpx
import pytest
from pydantic import JsonValue

from ragson_server.infrastructure.connections.subscription_models import (
    SubscriptionModelsFetcher,
    fetch_models_dev_facts,
    fetch_ollama_cloud_models,
    fetch_opencode_go_models,
)
from ragson_testkit.wiremock import Lane

OPENCODE_LIST: JsonValue = {
    "data": [
        {"id": "jev-1.16", "type": "decision", "go": None, "cost": None},
        {"id": "qwen3-embedding-8b", "type": "embedding"},
        {"id": "new-kind", "type": "video"},
        {"id": "no-type"},
        {
            "id": "glm-5.3",
            "type": "chat",
            "limit": {"context": 1000000},
            "cost": {
                "text": {
                    "input": {"price": 1.4, "cache": {"read": 0.26, "write": {"12h": 3, "30m": 2}}},
                    "output": {"price": 4.4},
                }
            },
            "capabilities": {"tools": {"supported": True}, "temperature": False},
            "api": {"chat-completions": {"capabilities": {"tools": {"choice": ["auto", "tool"]}}}},
            "go": {"training": True},
        },
    ]
}
OLLAMA_LIST: JsonValue = {
    "models": [
        {"model": "glm-5.3", "capabilities": ["thinking", "completion", "tools"]},
        {"model": "clef:27b", "capabilities": ["decision", "vision"]},
    ]
}


async def test_each_model_of_opencode_go_has_its_capability_and_its_facts(
    lane: Lane, http_client: httpx.AsyncClient
):
    lane.answer_next("models", OPENCODE_LIST)

    models = await fetch_opencode_go_models(
        http_client, origin=lane.root_url(), api_key=None, timeout_seconds=5
    )

    assert {model.model_id: model.capability for model in models} == {
        "jev-1.16": "decision",
        "qwen3-embedding-8b": "embedding",
        "no-type": "llm",
        "glm-5.3": "llm",
    }
    assert models[-1].model_dump() == {
        "model_id": "glm-5.3",
        "capability": "llm",
        "context_window_tokens": 1000000,
        "input_cost_per_million_tokens": 1.4,
        "output_cost_per_million_tokens": 4.4,
        "cache_read_cost_per_million_tokens": 0.26,
        "cache_write_cost_per_million_tokens": 2,
        "supports_tool_calling": True,
        "accepts_temperature": False,
        "tool_choices": ("auto",),
        "trains_on_data": True,
    }


@pytest.mark.parametrize(
    ("condition", "price"),
    [
        ({"date": {"gte": "2026-01-01"}}, 2.8),
        ({"date": {"gte": "2999-01-01"}}, 1.4),
        ({"utc_hours": {"gte": "00:00"}}, 1.4),
    ],
)
async def test_a_price_follows_the_date_rules_of_the_list(
    lane: Lane, http_client: httpx.AsyncClient, condition: JsonValue, price: float
):
    cost: JsonValue = {
        "text": {"input": {"price": 1.4}},
        "multipliers": [{"when": condition, "factor": 2}],
    }
    lane.answer_next("models", {"data": [{"id": "jev", "type": "decision", "cost": cost}]})

    (model,) = await fetch_opencode_go_models(
        http_client, origin=lane.root_url(), api_key=None, timeout_seconds=5
    )

    assert model.input_cost_per_million_tokens == price


async def test_each_model_of_ollama_cloud_has_its_capability(
    lane: Lane, http_client: httpx.AsyncClient
):
    lane.answer_next("api/tags", OLLAMA_LIST)

    models = await fetch_ollama_cloud_models(
        http_client, origin=lane.root_url(), api_key=None, timeout_seconds=5
    )

    assert [
        (model.model_id, model.capability, model.supports_tool_calling) for model in models
    ] == [
        ("glm-5.3", "llm", True),
        ("clef:27b", "decision", False),
    ]


@pytest.mark.parametrize(
    ("fetch", "checked_route"),
    [(fetch_opencode_go_models, "models"), (fetch_ollama_cloud_models, "api/balance")],
)
async def test_a_wrong_key_is_refused_before_any_model_call(
    lane: Lane,
    http_client: httpx.AsyncClient,
    fetch: SubscriptionModelsFetcher,
    checked_route: str,
):
    with pytest.raises(httpx.HTTPStatusError, match="401"):
        await fetch(
            http_client,
            origin=lane.root_url("unauthorized"),
            api_key="wrong-key",
            timeout_seconds=5,
        )

    (checked,) = lane.requests_to(checked_route)
    assert (checked.method, checked.headers["Authorization"]) == ("GET", "Bearer wrong-key")


async def test_models_dev_gives_the_facts_of_one_provider(
    lane: Lane, http_client: httpx.AsyncClient
):
    lane.answer_next(
        "api.json",
        {
            "another": {"models": {"glm-5.3": {"cost": {"input": 99}}}},
            "ollama-cloud": {
                "models": {
                    "beam": {"cost": None},
                    "glm-5.3": {
                        "tool_call": True,
                        "temperature": True,
                        "limit": {"context": 1000},
                        "cost": {"input": 1.4, "output": 4.4, "cache_read": 0.26},
                    },
                }
            },
        },
    )

    facts = await fetch_models_dev_facts(
        http_client, origin=lane.root_url(), provider_key="ollama-cloud", timeout_seconds=5
    )

    assert list(facts) == ["beam", "glm-5.3"]
    assert facts["glm-5.3"].model_dump(exclude_none=True) == {
        "context_window_tokens": 1000,
        "input_cost_per_million_tokens": 1.4,
        "output_cost_per_million_tokens": 4.4,
        "cache_read_cost_per_million_tokens": 0.26,
        "supports_tool_calling": True,
        "accepts_temperature": True,
    }
