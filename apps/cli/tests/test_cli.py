import json
from typing import override

import httpx
import pytest
from typer.testing import CliRunner

from ragson_cli.api_client import RagsonApi
from ragson_cli.cli import app as app_module
from ragson_cli.cli import connections as connections_module
from ragson_cli.cli.app import app

OPENAI = {
    "provider_type": "openai",
    "display_name": "OpenAI",
    "credential_fields": [{"name": "api_key", "kind": "secret", "required": True}],
}
BEDROCK = {
    "provider_type": "bedrock",
    "display_name": "Bedrock",
    "credential_fields": [
        {"name": "aws_access_key_id", "kind": "secret", "required": True},
        {"name": "aws_secret_access_key", "kind": "secret", "required": True},
    ],
}
QDRANT = {
    "infrastructure_type": "qdrant",
    "kind": "vector_store",
    "display_name": "Qdrant",
    "credential_fields": [
        {"name": "url", "kind": "url", "required": True},
        {"name": "api_key", "kind": "secret", "required": False},
    ],
}
CREATED = {"connection_id": "usr_1", "display_name": "T"}


@pytest.fixture
def cli(fake_api, monkeypatch, tmp_path):
    transport = httpx.MockTransport(fake_api.handle)

    class FakeTransportApi(RagsonApi):
        @classmethod
        @override
        def from_settings(cls, settings, *, transport=transport):
            return super().from_settings(settings, transport=transport)

        @classmethod
        @override
        def without_token(cls, settings, *, transport=transport):
            return super().without_token(settings, transport=transport)

    monkeypatch.setattr(connections_module, "RagsonApi", FakeTransportApi)
    monkeypatch.setattr(app_module, "RagsonApi", FakeTransportApi)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("ADMIN_API_TOKEN", "secret")
    monkeypatch.setenv("RAGSON_DATA_DIRECTORY", str(tmp_path / "data"))
    for name in ("RAGSON_WEB_URL", "RAGSON_API_URL", "RAGSON_MCP_HOST", "RAGSON_MCP_PORT"):
        monkeypatch.delenv(name, raising=False)
    return CliRunner()


def test_a_secret_from_stdin_reaches_the_api_and_never_the_arguments(cli, fake_api):
    fake_api.answer("GET", "/providers/types", {"types": [OPENAI]})
    fake_api.answer("POST", "/providers/connections", CREATED, 201)
    fake_api.answer("POST", "/providers/connections/usr_1/test", {"state": "ok"})

    outcome = cli.invoke(
        app,
        ["providers", "add", "openai", "--name", "T", "--capability", "llm", "--secret-stdin"],
        input="sk-test\n",
    )

    assert outcome.exit_code == 0, outcome.output
    assert fake_api.json_sent("POST", "/providers/connections") == {
        "provider_type": "openai",
        "display_name": "T",
        "settings": {},
        "secrets": {"api_key": "sk-test"},
        "enabled_capabilities": ["llm"],
    }
    assert "Connection usr_1 created. Test: ok" in outcome.output
    assert "sk-test" not in outcome.output


def test_a_store_asks_for_its_optional_secret_with_a_hidden_prompt(cli, fake_api):
    fake_api.answer("GET", "/infrastructure/types", {"types": [QDRANT]})
    fake_api.answer("POST", "/infrastructure/connections", CREATED, 201)
    fake_api.answer("POST", "/infrastructure/connections/usr_1/test", {"state": "ok"})

    outcome = cli.invoke(
        app,
        ["infrastructure", "add", "qdrant", "--name", "Cloud", "--setting", "url=https://q.test"],
        input="qdrant-key\n",
    )

    assert outcome.exit_code == 0, outcome.output
    assert "api_key (hidden, Enter to skip)" in outcome.output
    body = fake_api.json_sent("POST", "/infrastructure/connections")
    assert body["settings"] == {"url": "https://q.test"}
    assert body["secrets"] == {"api_key": "qdrant-key"}


def test_stdin_refuses_a_connection_with_two_secrets(cli, fake_api):
    fake_api.answer("GET", "/providers/types", {"types": [BEDROCK]})

    outcome = cli.invoke(
        app,
        ["providers", "add", "bedrock", "--name", "B", "--capability", "llm", "--secret-stdin"],
        input="one\n",
    )

    assert outcome.exit_code == 1
    assert "exactly one secret" in outcome.output
    assert fake_api.sent("POST", "/providers/connections") == []


def test_an_update_asks_only_for_the_named_secret(cli, fake_api):
    fake_api.answer("PATCH", "/providers/connections/usr_1", CREATED)
    fake_api.answer("POST", "/providers/connections/usr_1/test", {"state": "ok"})

    outcome = cli.invoke(
        app, ["providers", "update", "usr_1", "--secret", "api_key"], input="rotated\n"
    )

    assert outcome.exit_code == 0, outcome.output
    assert fake_api.json_sent("PATCH", "/providers/connections/usr_1") == {
        "display_name": None,
        "settings": None,
        "secrets": {"api_key": "rotated"},
    }


def test_setup_reads_the_token_file_and_sends_no_bearer_token(cli, fake_api, tmp_path):
    token_file = tmp_path / "data" / "auth" / "setup-token"
    token_file.parent.mkdir(parents=True)
    token_file.write_text("token-from-file")
    fake_api.answer("POST", "/auth/setup", {"setup_required": False}, 201)

    outcome = cli.invoke(app, ["setup"], input="bryan\nhorse battery\nhorse battery\n")

    request = fake_api.sent("POST", "/auth/setup")[0]
    assert outcome.exit_code == 0, outcome.output
    assert json.loads(request.content) == {
        "setup_token": "token-from-file",
        "username": "bryan",
        "password": "horse battery",
    }
    assert "Authorization" not in request.headers
    assert "Sign in at http://localhost:8080/sign-in" in outcome.output


def test_an_api_error_prints_its_detail_and_exits_with_one(cli, fake_api):
    fake_api.answer("POST", "/auth/setup", {"detail": "setup token is not valid"}, 403)

    outcome = cli.invoke(app, ["setup"], input="wrong\nbryan\npw-123456\npw-123456\n")

    assert outcome.exit_code == 1
    assert "setup token is not valid" in outcome.output


def test_the_mcp_command_uses_the_configured_port(cli, monkeypatch):
    monkeypatch.setenv("RAGSON_MCP_PORT", "9000")

    outcome = cli.invoke(app, ["mcp-command"])

    assert outcome.output.strip() == (
        "claude mcp add --scope user --transport http ragson http://localhost:9000/mcp"
    )
