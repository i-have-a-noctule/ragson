import json

import httpx
import pytest

from ragson_agent.api_client import RagsonApi
from ragson_agent.errors import BackendUnreachableError, MissingAdminTokenError, RagsonApiError
from ragson_agent.schemas import UploadFile
from ragson_agent.settings import AgentSettings


def settings_with(token: str | None) -> AgentSettings:
    return AgentSettings.model_validate(
        {"ADMIN_API_TOKEN": token, "RAGSON_API_URL": "http://api.test"}
    )


def api_answering(handler) -> RagsonApi:
    return RagsonApi.from_settings(settings_with("secret"), transport=httpx.MockTransport(handler))


async def test_every_call_sends_the_bearer_token_and_returns_json():
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"ok": True})

    async with api_answering(handler) as api:
        body = await api.get("/health", params={"limit": 5, "every": True, "skip": None})

    assert body == {"ok": True}
    assert seen[0].headers["Authorization"] == "Bearer secret"
    assert seen[0].url.params == httpx.QueryParams({"limit": "5", "every": "true"})


async def test_an_api_error_carries_its_status_and_detail():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404, json={"detail": "experiment not found: e1"})

    async with api_answering(handler) as api:
        with pytest.raises(RagsonApiError) as raised:
            await api.get("/experiments/e1")

    assert raised.value.status_code == 404
    assert raised.value.detail == "experiment not found: e1"


async def test_a_validation_error_names_each_field():
    def handler(request: httpx.Request) -> httpx.Response:
        detail = [{"loc": ["body", "name"], "msg": "Field required", "type": "missing"}]
        return httpx.Response(422, json={"detail": detail})

    async with api_answering(handler) as api:
        with pytest.raises(RagsonApiError) as raised:
            await api.post("/experiments", json={})

    assert raised.value.detail == "name: Field required"


async def test_a_connection_error_names_the_api_url():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    async with api_answering(handler) as api:
        with pytest.raises(BackendUnreachableError, match=r"http://api\.test"):
            await api.get("/health")


async def test_an_upload_sends_the_files_and_the_form_fields():
    bodies: list[bytes] = []

    def handler(request: httpx.Request) -> httpx.Response:
        bodies.append(request.read())
        return httpx.Response(202, content=json.dumps({"status": "pending"}))

    async with api_answering(handler) as api:
        await api.upload(
            "/knowledge-bases/kb/draft",
            files=[UploadFile(field_name="files", file_name="a.md", content=b"# A")],
            form={"composer": "keep"},
        )

    assert b'filename="a.md"' in bodies[0]
    assert b"keep" in bodies[0]


def test_an_authenticated_client_needs_the_admin_token():
    with pytest.raises(MissingAdminTokenError):
        RagsonApi.from_settings(settings_with(None))
