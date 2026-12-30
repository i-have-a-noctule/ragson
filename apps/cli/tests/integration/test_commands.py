"""The `ragson` commands of a terminal, against the real server.

Catches:
- a command that prints the secret that the user typed
- a connection that the command reports and the server does not have
- a first admin that can not sign in
- a mistake of the user that ends with a traceback and not with a sentence
"""

from collections.abc import Callable
from pathlib import Path

import httpx
import pytest
from typer.testing import CliRunner, Result

from ragson_cli.cli.app import app
from ragson_testkit.server import RunningServer
from ragson_testkit.stack import TestStack
from ragson_testkit.wiremock import Lane

SECRET = "sk-typed-secret-7d3a"
PASSWORD = "correct horse battery staple"


@pytest.fixture
def server(start_server: Callable[..., RunningServer]) -> RunningServer:
    return start_server({})


@pytest.fixture
def ragson(server: RunningServer, tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Runs one command in an empty folder, as a user who typed the answers of its prompts."""
    monkeypatch.chdir(tmp_path)
    environment = {
        "RAGSON_API_URL": server.base_url,
        "ADMIN_API_TOKEN": server.admin_token,
        "RAGSON_DATA_DIRECTORY": str(server.data_directory),
    }

    def run(*arguments: str, typed: str = "") -> Result:
        return CliRunner().invoke(app, arguments, input=typed, env=environment)

    return run


def test_a_provider_added_from_the_terminal_works_and_its_key_stays_hidden(
    server: RunningServer, lane: Lane, ragson: Callable[..., Result]
):
    added = ragson(
        *("providers", "add", "openai_compatible", "--name", "Team provider"),
        *("--capability", "embedding", "--setting", f"api_base={lane.base_url()}"),
        *("--setting", "embedding_models=topic-embedding"),
        typed=f"{SECRET}\n",
    )

    connections = server.client.get("/providers/connections").json()
    saved = next(row for row in connections if row["display_name"] == "Team provider")
    assert added.exit_code == 0, added.output
    assert saved["connection_id"] in added.output
    assert saved["secret_hints"]["api_key"]
    assert SECRET not in added.output


def test_a_store_added_from_the_terminal_answers(
    server: RunningServer, stack: TestStack, ragson: Callable[..., Result]
):
    added = ragson(
        *("infrastructure", "add", "qdrant", "--name", "Team store"),
        *("--setting", f"url=http://{stack.address('qdrant', 6333)}"),
        typed="\n",
    )

    connections = server.client.get("/infrastructure/connections").json()
    saved = next(row for row in connections if row["display_name"] == "Team store")
    assert added.exit_code == 0, added.output
    assert saved["status"]["state"] == "ok"


def test_the_setup_command_creates_an_admin_who_can_sign_in(
    server: RunningServer, ragson: Callable[..., Result]
):
    created = ragson("setup", typed=f"admin\n{PASSWORD}\n{PASSWORD}\n")

    signed_in = httpx.post(
        f"{server.base_url}/auth/sign-in", json={"username": "admin", "password": PASSWORD}
    )
    assert created.exit_code == 0, created.output
    assert signed_in.status_code == 200
    assert PASSWORD not in created.output


@pytest.mark.parametrize(
    ("arguments", "sentence"),
    [
        (("infrastructure", "add", "oracle", "--name", "Wrong"), "oracle"),
        (
            ("infrastructure", "add", "qdrant", "--name", "Wrong", "--setting", "url"),
            "must be key=value",
        ),
    ],
)
def test_a_mistake_of_the_user_gets_a_sentence(
    ragson: Callable[..., Result], arguments: tuple[str, ...], sentence: str
):
    refused = ragson(*arguments)

    assert refused.exit_code == 1
    assert sentence in refused.output
    assert "Traceback" not in refused.output
