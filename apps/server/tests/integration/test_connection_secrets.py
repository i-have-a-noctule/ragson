"""Secrets that the server replaces by itself, on the real connection store.

Catches:
- a rename that puts back a secret that the server just replaced, so the next call is refused
- a replaced secret that gives the connection a new revision, so running experiments lose it
"""

import asyncio
from pathlib import Path

import pytest
from cryptography.fernet import Fernet
from pydantic import SecretStr

from ragson_server.application.connections.schemas import ConnectionDraft, ConnectionPatch
from ragson_server.application.infrastructure.service import InfrastructureConnectionService
from ragson_server.config import Settings
from ragson_server.infrastructure.connections.secret_cipher import SecretCipher
from ragson_server.infrastructure.connections.sqlite.connection_store import SQLiteConnectionStore


@pytest.fixture
async def connections(tmp_path: Path) -> InfrastructureConnectionService:
    store = SQLiteConnectionStore(database_path=tmp_path / "connections.sqlite3")
    await store.prepare()
    return InfrastructureConnectionService(
        settings=Settings(),
        store=store,
        cipher=SecretCipher([Fernet.generate_key()]),
        environment_connections=[],
        builtin_connections=[],
    )


@pytest.fixture
async def connection_id(connections: InfrastructureConnectionService) -> str:
    saved = await connections.create_connection(
        ConnectionDraft(
            connection_type="neo4j",
            display_name="Team graph",
            settings={"uri": "bolt://graph:7687", "user": "neo4j"},
            secrets={"password": SecretStr("first")},
        )
    )
    return saved.connection_id


async def test_a_replaced_secret_keeps_the_revision(
    connections: InfrastructureConnectionService, connection_id: str
):
    revision = await connections.revision_of(connection_id)

    await connections.replace_secrets(connection_id, {"password": "second"})

    credentials = await connections.get_credentials(connection_id)
    assert credentials.secret("password") == "second"
    assert await connections.revision_of(connection_id) == revision


@pytest.mark.parametrize("attempt", range(5))
async def test_a_rename_at_the_same_time_keeps_the_replaced_secret(
    connections: InfrastructureConnectionService, connection_id: str, attempt: int
):
    await asyncio.gather(
        connections.update_connection(connection_id, ConnectionPatch(display_name="Our graph")),
        connections.replace_secrets(connection_id, {"password": "second"}),
    )

    credentials = await connections.get_credentials(connection_id)
    assert credentials.secret("password") == "second"
    assert credentials.connection.display_name == "Our graph"
