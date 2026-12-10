import pytest

from ragson_agent.settings import AgentSettings


@pytest.fixture(autouse=True)
def isolated_environment(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    for name in ("RAGSON_WEB_URL", "RAGSON_API_URL", "RAGSON_MCP_HOST", "ADMIN_API_TOKEN"):
        monkeypatch.delenv(name, raising=False)


def test_the_api_url_defaults_to_the_web_proxy(monkeypatch):
    monkeypatch.setenv("ADMIN_API_TOKEN", "token")

    settings = AgentSettings()

    assert settings.api_url == "http://localhost:8080/api"
    assert settings.admin_api_token is not None
    assert settings.admin_api_token.get_secret_value() == "token"
    assert settings.mcp_url == "http://localhost:8765/mcp"


def test_an_explicit_api_url_wins_and_trailing_slashes_go(monkeypatch):
    monkeypatch.setenv("RAGSON_WEB_URL", "http://localhost:5174/")
    monkeypatch.setenv("RAGSON_API_URL", "http://server:8000/")

    settings = AgentSettings()

    assert settings.web_url == "http://localhost:5174"
    assert settings.api_url == "http://server:8000"


def test_settings_read_the_env_file_of_the_working_folder(tmp_path):
    (tmp_path / ".env").write_text("ADMIN_API_TOKEN=from-file\nOPENAI_API_KEY=ignored\n")

    settings = AgentSettings()

    assert settings.admin_api_token is not None
    assert settings.admin_api_token.get_secret_value() == "from-file"
