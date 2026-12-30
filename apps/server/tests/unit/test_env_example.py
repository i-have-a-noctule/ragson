"""`.env.example` lists every setting of the server, and an empty value means that nothing is set.

Catches:
- a new setting that no user can find, or a removed one that stays in the example
- a stated default that differs from the default of the code
- a copied example that turns on a provider, or that replaces a default with an empty value
- a container that passes an empty variable to a library
"""

import json
import os
import re
import shutil
import subprocess
from enum import StrEnum
from itertools import pairwise
from pathlib import Path

import pytest
from pydantic import AliasChoices

from ragson_server.config import ENV_FILE, Settings, read_provider_environment
from ragson_server.infrastructure.catalogs.infrastructure_catalog import INFRASTRUCTURE_CATALOG
from ragson_server.infrastructure.catalogs.provider_catalog import PROVIDER_CATALOG
from ragson_server.infrastructure.connections.credentials import (
    AWS_PROFILE_VARIABLE,
    GOOGLE_APPLICATION_CREDENTIALS_VARIABLE,
    discover_infrastructure_environment_connections,
    discover_provider_environment_connections,
)

REPOSITORY_ROOT = Path(__file__).parents[4]
ENV_EXAMPLE = REPOSITORY_ROOT / ".env.example"
ENTRYPOINT = REPOSITORY_ROOT / "docker" / "entrypoint.sh"
ASSIGNMENT = re.compile(r"^([A-Z][A-Z0-9_]*)=(.*)$")
DEFAULT_COMMENT = re.compile(r"^# Default: (.+)$")
CLI_PREFIX = "RAGSON_"
# Read by Docker Compose and by the libraries, not by the settings of the server.
OTHER_VARIABLES = {
    "COMPOSE_PROFILES",
    "HF_HOME",
    "HF_TOKEN",
    "SERVER_MEMORY_LIMIT",
    AWS_PROFILE_VARIABLE,
    GOOGLE_APPLICATION_CREDENTIALS_VARIABLE,
}


def example_lines() -> list[str]:
    return ENV_EXAMPLE.read_text(encoding="utf-8").splitlines()


def example_variables() -> list[str]:
    return [match[1] for line in example_lines() if (match := ASSIGNMENT.match(line))]


def documented_defaults() -> dict[str, str]:
    lines = example_lines()
    return {
        variable[1]: default[1]
        for comment, line in pairwise(lines)
        if (default := DEFAULT_COMMENT.match(comment)) and (variable := ASSIGNMENT.match(line))
    }


def settings_variables() -> dict[str, str]:
    """The environment variable of each field of the settings."""
    variables = {}
    for field_name, field in Settings.model_fields.items():
        alias = field.validation_alias
        variables[field_name] = (
            str(alias.choices[0]) if isinstance(alias, AliasChoices) else field_name.upper()
        )
    return variables


def connection_variables() -> set[str]:
    return {
        variable
        for spec in (*PROVIDER_CATALOG.values(), *INFRASTRUCTURE_CATALOG.values())
        for field in spec.credential_fields
        for variable in (field.environment_variable, *field.fallback_environment_variables)
        if variable is not None
    }


def as_env_value(default: object) -> str:
    match default:
        case bool():
            return str(default).lower()
        case StrEnum():
            return default.value
        case Path():
            return f"./{default}"
        case float():
            return f"{default:g}"
        case tuple():
            return json.dumps(default)
        case _:
            return str(default)


@pytest.fixture
def clean_environment(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.chdir(tmp_path)
    for variable in {*example_variables(), *connection_variables()}:
        monkeypatch.delenv(variable, raising=False)


def test_the_example_lists_every_variable_once_and_no_other() -> None:
    variables = [name for name in example_variables() if not name.startswith(CLI_PREFIX)]

    assert len(variables) == len(set(variables))
    assert set(variables) == {
        *settings_variables().values(),
        *connection_variables(),
        *OTHER_VARIABLES,
    }


def test_every_value_of_the_example_is_empty() -> None:
    filled = [line for line in example_lines() if (m := ASSIGNMENT.match(line)) and m[2]]

    assert filled == []


def test_the_example_states_the_default_of_each_setting() -> None:
    defaults = {
        variable: as_env_value(default)
        for field_name, variable in settings_variables().items()
        if (default := Settings.model_fields[field_name].default) not in (None, "")
    }
    documented = documented_defaults()

    assert {variable: documented.get(variable) for variable in defaults} == defaults


@pytest.mark.usefixtures("clean_environment")
def test_a_copied_example_changes_no_setting(tmp_path: Path) -> None:
    without_file = Settings()
    shutil.copy(ENV_EXAMPLE, tmp_path / ENV_FILE)

    assert Settings() == without_file


@pytest.mark.usefixtures("clean_environment")
def test_a_copied_example_turns_on_no_provider_store_or_parser() -> None:
    environment = read_provider_environment(ENV_EXAMPLE)

    assert discover_provider_environment_connections(environment) == ()
    assert discover_infrastructure_environment_connections(environment) == ()


@pytest.fixture
def empty_process_variables(clean_environment: None, monkeypatch: pytest.MonkeyPatch) -> None:
    """Docker Compose passes each empty value of .env as an empty process variable."""
    for variable in example_variables():
        monkeypatch.setenv(variable, "")


@pytest.mark.usefixtures("empty_process_variables")
def test_empty_process_variables_are_not_set_either() -> None:
    settings = Settings()
    environment = read_provider_environment(ENV_EXAMPLE)

    assert (settings.chunk_size_chars, settings.rerank_connection_id, settings.admin_api_token) == (
        1200,
        "builtin:local",
        None,
    )
    assert discover_provider_environment_connections(environment) == ()
    assert discover_infrastructure_environment_connections(environment) == ()


@pytest.mark.usefixtures("clean_environment")
def test_a_filled_value_turns_on_only_its_own_connection(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        ENV_EXAMPLE.read_text(encoding="utf-8")
        .replace("\nOPENAI_API_KEY=\n", "\nOPENAI_API_KEY=test-key\n")
        .replace("\nWEAVIATE_URL=\n", "\nWEAVIATE_URL=http://weaviate:8080\n")
        # Neo4j also needs its password, so this one stays off.
        .replace("\nNEO4J_URI=\n", "\nNEO4J_URI=bolt://neo4j:7687\n"),
        encoding="utf-8",
    )
    environment = read_provider_environment(env_file)

    providers = discover_provider_environment_connections(environment)
    stores = discover_infrastructure_environment_connections(environment)

    assert [connection.connection_id for connection in providers] == ["env:openai"]
    assert [connection.connection_id for connection in stores] == ["env:weaviate"]


def test_the_containers_start_without_the_empty_variables() -> None:
    result = subprocess.run(
        ["sh", str(ENTRYPOINT), "env"],
        env={
            "PATH": os.environ["PATH"],
            "ADMIN_API_TOKEN": "test-token",
            "HF_HOME": "",
            "AWS_PROFILE": "",
            "CHAT_MODEL": "a=b",
        },
        capture_output=True,
        text=True,
        check=True,
    )
    started_with = dict(line.split("=", 1) for line in result.stdout.splitlines())

    assert started_with["ADMIN_API_TOKEN"] == "test-token"
    assert started_with["CHAT_MODEL"] == "a=b"
    assert not {"HF_HOME", "AWS_PROFILE"} & started_with.keys()
