from datetime import timedelta
from pathlib import Path
from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from ragson_sdk.tracing.noop import NoopTracingRuntime
from ragson_server.application.connections.schemas import ConnectionDraft
from ragson_server.application.providers.model_verification import ModelVerifier
from ragson_server.application.providers.openrouter_catalog import OpenRouterCatalogCache
from ragson_server.application.providers.service import (
    LOCAL_CONNECTION_ID,
    ProviderConnectionService,
)
from ragson_server.application.providers.vercel_ai_gateway_catalog import (
    VercelAIGatewayCatalogCache,
)
from ragson_server.composition import (
    get_local_model_manager,
    get_provider_connection_service,
    get_settings,
    get_tracing,
)
from ragson_server.infrastructure.catalogs.schemas import ProviderType
from ragson_server.infrastructure.local_models.local_model_manager import LocalModelManager
from ragson_server.main import create_app
from tests.conftest import build_harness, install_app_overrides, prepared_connection_store

ADMIN_TOKEN = "test-admin-token"
ADMIN_HEADERS = {"Authorization": f"Bearer {ADMIN_TOKEN}"}
CATALOG_REFRESH = timedelta(hours=1)
BATCH_DELETE_PATH = "/providers/connections/batch-delete"


def make_provider_client(tmp_path: Path) -> tuple[TestClient, ProviderConnectionService]:
    harness = build_harness(tmp_path / "kbs", admin_api_token=ADMIN_TOKEN)
    local_models = LocalModelManager(marker_directory=tmp_path / "local_models")
    connections = ProviderConnectionService(
        settings=harness.settings,
        store=prepared_connection_store(tmp_path / "providers.sqlite3"),
        cipher=None,
        environment_connections=[],
        local_models=local_models,
        model_verifier=ModelVerifier(
            openrouter_catalog=OpenRouterCatalogCache(
                http_client=MagicMock(),
                refresh_after=CATALOG_REFRESH,
                retry_after=CATALOG_REFRESH,
                timeout_seconds=1.0,
                enabled=False,
            ),
            vercel_ai_gateway_catalog=VercelAIGatewayCatalogCache(
                http_client=MagicMock(),
                refresh_after=CATALOG_REFRESH,
                retry_after=CATALOG_REFRESH,
                timeout_seconds=1.0,
                enabled=False,
            ),
        ),
    )
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: harness.settings
    app.dependency_overrides[get_tracing] = NoopTracingRuntime
    app.dependency_overrides[get_provider_connection_service] = lambda: connections
    app.dependency_overrides[get_local_model_manager] = lambda: local_models
    install_app_overrides(app, harness)
    return TestClient(app), connections


async def create_ollama_connection(connections: ProviderConnectionService, name: str) -> str:
    return (
        await connections.create_connection(
            ConnectionDraft(
                connection_type=ProviderType.OLLAMA.value,
                display_name=name,
                settings={"api_base": f"http://{name}:11434"},
            )
        )
    ).connection_id


async def test_batch_delete_removes_every_provider_connection(tmp_path):
    client, connections = make_provider_client(tmp_path)
    with client:
        connection_ids = [
            await create_ollama_connection(connections, "first"),
            await create_ollama_connection(connections, "second"),
        ]
        response = client.post(
            BATCH_DELETE_PATH, headers=ADMIN_HEADERS, json={"connection_ids": connection_ids}
        )
        remaining = client.get("/providers/connections").json()

    assert response.status_code == 200, response.text
    assert response.json() == {"deleted": connection_ids, "failures": []}
    assert [connection["connection_id"] for connection in remaining] == [LOCAL_CONNECTION_ID]


async def test_batch_delete_refuses_built_in_and_unknown_provider_connections(tmp_path):
    client, connections = make_provider_client(tmp_path)
    with client:
        connection_id = await create_ollama_connection(connections, "ollama")
        single_failures = {
            refused_id: client.delete(f"/providers/connections/{refused_id}", headers=ADMIN_HEADERS)
            for refused_id in (LOCAL_CONNECTION_ID, "usr_missing")
        }
        response = client.post(
            BATCH_DELETE_PATH,
            headers=ADMIN_HEADERS,
            json={"connection_ids": [LOCAL_CONNECTION_ID, "usr_missing", connection_id]},
        )

    assert response.status_code == 200, response.text
    assert [single.status_code for single in single_failures.values()] == [409, 404]
    assert response.json() == {
        "deleted": [connection_id],
        "failures": [
            {"id": refused_id, "detail": single.json()["detail"]}
            for refused_id, single in single_failures.items()
        ],
    }


def test_batch_delete_rejects_an_empty_or_repeated_provider_list(tmp_path):
    client, _ = make_provider_client(tmp_path)
    with client:
        empty = client.post(BATCH_DELETE_PATH, headers=ADMIN_HEADERS, json={"connection_ids": []})
        repeated = client.post(
            BATCH_DELETE_PATH,
            headers=ADMIN_HEADERS,
            json={"connection_ids": ["usr_same", "usr_same"]},
        )

    assert empty.status_code == 422
    assert repeated.status_code == 422
