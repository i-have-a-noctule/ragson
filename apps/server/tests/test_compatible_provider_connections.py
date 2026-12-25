import asyncio
from pathlib import Path
from typing import override
from unittest.mock import MagicMock

import pytest

from ragson_sdk.core.call_attempts import CallAttempts
from ragson_sdk.core.errors import ProviderAuthenticationError
from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.language_models.errors import LanguageModelRequestError
from ragson_sdk.testing.embeddings import FakeEmbeddingModel
from ragson_sdk.testing.language_models import FAKE_ANSWER, FakeLanguageModel
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.tracing.noop import NoopTracingRuntime
from ragson_server.application.connections.schemas import ConnectionDraft
from ragson_server.application.providers.call_arguments import build_litellm_arguments
from ragson_server.application.providers.connection_failures import failure_cause_of
from ragson_server.application.providers.connection_testing import (
    run_connection_test,
    run_draft_connection_test,
)
from ragson_server.application.providers.factory import ProviderFactory
from ragson_server.application.providers.model_listing import list_connection_models
from ragson_server.application.providers.openrouter_catalog import OpenRouterCatalog
from ragson_server.application.providers.schemas import (
    DraftConnectionTestRequest,
    ProviderConnectionView,
)
from ragson_server.application.providers.service import ProviderConnectionService
from ragson_server.application.providers.vercel_ai_gateway_catalog import (
    VercelAIGatewayCatalogCache,
)
from ragson_server.composition import get_provider_factory
from ragson_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderCredentials,
    ProviderType,
)
from ragson_server.infrastructure.connections.credentials import parse_model_ids
from ragson_server.infrastructure.connections.schemas import (
    ConnectionFailureCause,
    ConnectionState,
    ConnectionStatus,
)
from ragson_server.infrastructure.local_models.local_model_manager import LocalModelManager
from tests.test_provider_connections import (
    ADMIN_HEADERS,
    CATALOG_REFRESH,
    make_provider_client,
)

DRAFT_TEST_PATH = "/providers/connections/draft-test"
CONFIGURED_ATTEMPTS = 3
ZAI_API_BASE = "https://api.z.ai/api/anthropic"


class AnsweringProviderFactory(ProviderFactory):
    def __init__(self, *, connections: ProviderConnectionService, tmp_path: Path) -> None:
        super().__init__(
            connections=connections,
            local_models=LocalModelManager(marker_directory=tmp_path / "local_models"),
            tracing=NoopTracingRuntime(),
            settings=connections._settings,  # pyright: ignore[reportPrivateUsage]
            call_attempts=CallAttempts.fixed(CONFIGURED_ATTEMPTS),
            http_client=MagicMock(),
        )
        self.tested_models: list[str] = []
        self.attempts_of_tests: list[int] = []

    @override
    def build_language_model(
        self,
        credentials: ProviderCredentials,
        model: str,
        *,
        tracing: TracingRuntime | None,
        generation_options: JsonObject | None = None,
    ) -> LanguageModel:
        self.tested_models.append(model)
        self.attempts_of_tests.append(CallAttempts.fixed(CONFIGURED_ATTEMPTS).current())
        return FakeLanguageModel(model_name=model)

    @override
    def build_embedding_model(
        self, credentials: ProviderCredentials, model: str, *, tracing: TracingRuntime | None
    ) -> EmbeddingModel:
        self.tested_models.append(model)
        return FakeEmbeddingModel(model_name=model)


def anthropic_compatible_draft(models: str) -> JsonObject:
    return {
        "provider_type": ProviderType.ANTHROPIC_COMPATIBLE.value,
        "display_name": "Z.ai",
        "enabled_capabilities": [ProviderCapability.LLM.value],
        "settings": {"api_base": ZAI_API_BASE, "models": models},
        "secrets": {"api_key": "test-key"},
    }


def test_model_ids_are_split_trimmed_and_deduplicated():
    assert parse_model_ids(" glm-5.4,\nglm-5.3-flash , glm-5.4,, ") == ("glm-5.4", "glm-5.3-flash")


async def test_saved_model_ids_are_normalized_and_never_sent_to_the_provider(tmp_path):
    _, connections = make_provider_client(tmp_path)
    view = await connections.create_connection(
        ConnectionDraft(
            connection_type=ProviderType.OPENAI_COMPATIBLE.value,
            display_name="vLLM",
            enabled_capabilities=(ProviderCapability.LLM.value,),
            settings={"api_base": "http://localhost:8000/v1", "models": "glm-5.4,\nqwen3"},
        )
    )
    credentials = await connections.get_credentials(view.connection_id)
    arguments = build_litellm_arguments(
        credentials, ProviderCapability.LLM, "glm-5.4", timeout_seconds=1.0
    )

    assert view.settings["models"] == "glm-5.4, qwen3"
    assert "models" not in arguments.keyword_arguments
    assert arguments.model == "openai/glm-5.4"


async def test_a_compatible_connection_lists_each_model_id_only_for_its_type(tmp_path):
    _, connections = make_provider_client(tmp_path)
    view = await connections.create_connection(
        ConnectionDraft(
            connection_type=ProviderType.OPENAI_COMPATIBLE.value,
            display_name="vLLM",
            enabled_capabilities=(ProviderCapability.LLM.value,),
            settings={
                "api_base": "http://localhost:8000/v1",
                "models": "glm-5.4, qwen3",
                "embedding_models": "bge-m3",
            },
        )
    )

    async def listed(capability: ProviderCapability) -> list[tuple[str, str]]:
        options = await list_connection_models(
            view.connection_id,
            capability,
            live=False,
            connections=connections,
            local_models=LocalModelManager(marker_directory=tmp_path / "local_models"),
            settings=connections._settings,  # pyright: ignore[reportPrivateUsage]
            openrouter_catalog=OpenRouterCatalog(),
            vercel_ai_gateway_catalog_cache=VercelAIGatewayCatalogCache(
                http_client=MagicMock(),
                refresh_after=CATALOG_REFRESH,
                retry_after=CATALOG_REFRESH,
                timeout_seconds=1.0,
                enabled=False,
            ),
            http_client=MagicMock(),
        )
        return [(option.model, option.source) for option in options]

    assert await listed(ProviderCapability.LLM) == [
        ("glm-5.4", "configured"),
        ("qwen3", "configured"),
    ]
    assert await listed(ProviderCapability.EMBEDDING) == [("bge-m3", "configured")]


def test_draft_test_asks_the_first_model_id_and_returns_its_answer(tmp_path):
    client, connections = make_provider_client(tmp_path)
    factory = AnsweringProviderFactory(connections=connections, tmp_path=tmp_path)
    client.app.dependency_overrides[get_provider_factory] = lambda: factory  # pyright: ignore[reportAttributeAccessIssue]
    with client:
        response = client.post(
            DRAFT_TEST_PATH,
            headers=ADMIN_HEADERS,
            json=anthropic_compatible_draft("glm-5.4, glm-5.3-flash"),
        )
        saved = client.get("/providers/connections").json()

    assert response.status_code == 200, response.text
    status = response.json()
    assert status["state"] == "ok"
    (check,) = status["checks"]
    assert check["model"] == "glm-5.4"
    assert check["answer"] == FAKE_ANSWER
    assert factory.tested_models == ["glm-5.4"]
    assert factory.attempts_of_tests == [1]
    assert all(connection["display_name"] != "Z.ai" for connection in saved)


def test_draft_test_without_a_model_id_is_not_tested(tmp_path):
    client, connections = make_provider_client(tmp_path)
    factory = AnsweringProviderFactory(connections=connections, tmp_path=tmp_path)
    client.app.dependency_overrides[get_provider_factory] = lambda: factory  # pyright: ignore[reportAttributeAccessIssue]
    with client:
        response = client.post(
            DRAFT_TEST_PATH, headers=ADMIN_HEADERS, json=anthropic_compatible_draft("")
        )

    status = response.json()
    assert status["state"] == ConnectionState.UNVERIFIED.value
    assert status["checked_at"] is None
    assert status["checks"] == []
    assert factory.tested_models == []


async def saved_openai_compatible(
    connections: ProviderConnectionService, *capabilities: ProviderCapability
) -> ProviderConnectionView:
    return await connections.create_connection(
        ConnectionDraft(
            connection_type=ProviderType.OPENAI_COMPATIBLE.value,
            display_name="vLLM",
            enabled_capabilities=tuple(capability.value for capability in capabilities),
            settings={"api_base": "http://localhost:8000/v1", "models": "glm-5.4"},
        )
    )


async def test_a_test_of_one_model_keeps_the_other_stored_checks(tmp_path):
    _, connections = make_provider_client(tmp_path)
    factory = AnsweringProviderFactory(connections=connections, tmp_path=tmp_path)
    saved = await saved_openai_compatible(
        connections, ProviderCapability.LLM, ProviderCapability.EMBEDDING
    )
    connection_id = saved.connection_id
    await run_connection_test(
        connection_id,
        {ProviderCapability.EMBEDDING: "bge-m3"},
        connections=connections,
        factory=factory,
    )

    await run_connection_test(
        connection_id, {ProviderCapability.LLM: "qwen3"}, connections=connections, factory=factory
    )

    stored = await connections.connection_status(connection_id)
    assert {check.check_name: check.model for check in stored.checks} == {
        "embedding": "bge-m3",
        "llm": "qwen3",
    }
    assert factory.tested_models == ["bge-m3", "qwen3"]


async def test_a_later_test_waits_for_the_running_one_and_keeps_its_result(tmp_path):
    _, connections = make_provider_client(tmp_path)
    factory = AnsweringProviderFactory(connections=connections, tmp_path=tmp_path)
    saved = await saved_openai_compatible(connections, ProviderCapability.LLM)

    await asyncio.gather(
        *(
            run_connection_test(
                saved.connection_id, requested_models, connections=connections, factory=factory
            )
            for requested_models in ({}, {ProviderCapability.LLM: "qwen3"})
        )
    )

    assert factory.tested_models == ["glm-5.4", "qwen3"]
    stored = await connections.connection_status(saved.connection_id)
    assert [check.model for check in stored.checks] == ["qwen3"]


@pytest.mark.parametrize(
    ("models", "stored_state"),
    [("glm-5.4", ConnectionState.OK), ("glm-5.3-flash", ConnectionState.FAILING)],
)
async def test_only_a_draft_test_without_edits_is_stored(tmp_path, models, stored_state):
    _, connections = make_provider_client(tmp_path)
    factory = AnsweringProviderFactory(connections=connections, tmp_path=tmp_path)
    saved = await saved_openai_compatible(connections, ProviderCapability.LLM)
    await connections.save_status(
        saved.connection_id, ConnectionStatus(state=ConnectionState.FAILING)
    )

    status = await run_draft_connection_test(
        DraftConnectionTestRequest(
            provider_type=ProviderType.OPENAI_COMPATIBLE,
            display_name=saved.display_name,
            enabled_capabilities=saved.enabled_capabilities,
            settings={**saved.settings, "models": models},
            edited_connection_id=saved.connection_id,
        ),
        connections=connections,
        factory=factory,
    )

    assert status.state is ConnectionState.OK
    assert (await connections.connection_status(saved.connection_id)).state is stored_state


def test_draft_test_refuses_a_draft_without_its_required_api_base(tmp_path):
    client, _ = make_provider_client(tmp_path)
    draft = anthropic_compatible_draft("glm-5.4")
    draft["settings"] = {"models": "glm-5.4"}
    with client:
        response = client.post(DRAFT_TEST_PATH, headers=ADMIN_HEADERS, json=draft)

    assert response.status_code == 422, response.text
    assert "api_base" in response.text


@pytest.mark.parametrize(
    ("error", "cause"),
    [
        (
            ProviderAuthenticationError("token expired or incorrect"),
            ConnectionFailureCause.KEY_REJECTED,
        ),
        (
            LanguageModelRequestError(
                'completion failed: litellm.BadRequestError: AnthropicException - {"code":"1211",'
                '"message":"[1211][Unknown Model, please check the model code.]"}'
            ),
            ConnectionFailureCause.UNKNOWN_MODEL,
        ),
        (
            LanguageModelRequestError(
                "completion failed: litellm.NotFoundError: The model `gpt-9` does not exist"
            ),
            ConnectionFailureCause.UNKNOWN_MODEL,
        ),
        (
            LanguageModelRequestError(
                'completion failed: litellm.InternalServerError: AnthropicException - {"error":'
                '{"message":"404 NOT_FOUND","type":"500"}}'
            ),
            ConnectionFailureCause.WRONG_URL,
        ),
        (
            LanguageModelRequestError(
                "completion failed: litellm.InternalServerError: [Errno 61] Connection refused"
            ),
            ConnectionFailureCause.UNREACHABLE,
        ),
        (
            LanguageModelRequestError(
                "completion failed: litellm.Timeout: Connection timed out after 30 seconds"
            ),
            ConnectionFailureCause.TIMEOUT,
        ),
        (LanguageModelRequestError("completion failed: something odd"), None),
    ],
)
def test_failure_causes_are_read_from_provider_errors(error, cause):
    assert failure_cause_of(error) is cause


async def test_an_edit_draft_sends_saved_secrets_only_to_the_saved_endpoint(tmp_path):
    _, connections = make_provider_client(tmp_path)
    view = await connections.create_connection(
        ConnectionDraft(
            connection_type=ProviderType.OPENAI_COMPATIBLE.value,
            display_name="vLLM",
            enabled_capabilities=(ProviderCapability.LLM.value,),
            settings={"api_base": "http://localhost:8000/v1"},
        )
    )

    def draft(api_base: str) -> ConnectionDraft:
        return ConnectionDraft(
            connection_type=ProviderType.OPENAI_COMPATIBLE.value,
            display_name="vLLM",
            enabled_capabilities=(ProviderCapability.LLM.value,),
            settings={"api_base": api_base},
        )

    kept = await connections.draft_credentials(
        draft("http://localhost:8000/v1"), edited_connection_id=view.connection_id
    )
    moved = await connections.draft_credentials(
        draft("https://elsewhere.example/v1"), edited_connection_id=view.connection_id
    )

    assert kept.connection.settings["api_base"] == "http://localhost:8000/v1"
    assert moved.secret_values == {}
