"""`.env.example` lists every setting of the CLI and of the MCP server.

Catches:
- a new setting of the CLI that no user can find, or a removed one that stays in the example
- an empty value that replaces a default
"""

import re
import shutil
from pathlib import Path

import pytest

from ragson_cli.settings import AgentSettings

ENV_EXAMPLE = Path(__file__).parents[4] / ".env.example"
PREFIX = "RAGSON_"
# Read by docker-compose.yml, not by the CLI.
COMPOSE_VARIABLES = {"RAGSON_VERSION"}


def example_variables() -> set[str]:
    return set(re.findall(r"^([A-Z][A-Z0-9_]*)=", ENV_EXAMPLE.read_text("utf-8"), re.MULTILINE))


def settings_variables() -> set[str]:
    return {
        str(field.validation_alias or f"{PREFIX}{field_name.upper()}")
        for field_name, field in AgentSettings.model_fields.items()
    }


def test_the_example_lists_every_variable_of_the_cli_and_no_other() -> None:
    assert settings_variables() <= example_variables()
    prefixed = {name for name in example_variables() if name.startswith(PREFIX)}
    assert prefixed - COMPOSE_VARIABLES <= settings_variables()


@pytest.fixture
def clean_environment(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.chdir(tmp_path)
    for variable in settings_variables():
        monkeypatch.delenv(variable, raising=False)


@pytest.mark.usefixtures("clean_environment")
def test_a_copied_example_changes_no_setting(tmp_path: Path) -> None:
    without_file = AgentSettings()
    shutil.copy(ENV_EXAMPLE, tmp_path / ".env")

    assert AgentSettings() == without_file


@pytest.fixture
def empty_process_variables(clean_environment: None, monkeypatch: pytest.MonkeyPatch) -> None:
    """Docker Compose passes each empty value of .env as an empty process variable."""
    for variable in settings_variables():
        monkeypatch.setenv(variable, "")


@pytest.mark.usefixtures("empty_process_variables")
def test_empty_process_variables_are_not_set_either() -> None:
    settings = AgentSettings()

    assert (settings.web_url, settings.mcp_port, settings.admin_api_token) == (
        "http://localhost:8080",
        8765,
        None,
    )
