"""The start of the server.

Catches:
- a knowledge base on disk that has no index after the first start
- the index of a deleted folder that stays in the store
- a start that loads the local model libraries, which takes seconds and hundreds of megabytes
"""

import re
import shutil
from collections.abc import Callable

from ragson_testkit.server import RunningServer
from ragson_testkit.waiting import wait_until

# The bootstrap deletes each collection that it does not know, so it gets a store of its own.
OWN_STORE = {"VECTOR_STORE_CONNECTION_ID": "env:lancedb", "LANCEDB_FOLDER": "own-store"}


async def wait_for_the_bootstrap(server: RunningServer) -> None:
    async def is_ready() -> bool:
        return server.client.get("/health").json()["knowledge_bases"] == "ready"

    await wait_until(is_ready, waits_for="the bootstrap")


def tables_of(server: RunningServer, knowledge_base_id: str) -> list[str]:
    """The tables of one knowledge base in the store of this server."""
    tables = server.data_directory.rglob("*.lance")
    return [table.name for table in tables if knowledge_base_id in table.name]


async def test_the_start_indexes_the_knowledge_bases_on_disk_and_forgets_deleted_ones(
    start_server: Callable[..., RunningServer],
):
    author = start_server(OWN_STORE)
    author.publish_documents("refunds", {"refunds.md": "A refund takes five days."})
    author.publish_documents("shipping", {"shipping.md": "Shipping costs four euros."})
    author.stop()
    folders = author.data_directory / "knowledge_bases"

    server = start_server(
        {
            **OWN_STORE,
            "BOOTSTRAP_ON_STARTUP": "true",
            "KNOWLEDGE_BASES_DIRECTORY": str(folders),
        }
    )
    await wait_for_the_bootstrap(server)
    assert tables_of(server, "shipping") != []
    answer = server.ask("refunds").json()
    assert answer["chunks"][0]["concept_path"] == "refunds.md.md"

    server.stop()
    shutil.rmtree(folders / "shipping")
    server.restart()
    await wait_for_the_bootstrap(server)

    listed = server.client.get("/knowledge-bases").json()
    assert [row["id"] for row in listed] == ["refunds"]
    assert tables_of(server, "shipping") == []


def test_the_start_does_not_load_the_local_model_libraries(
    start_server: Callable[..., RunningServer],
):
    server = start_server({"PYTHONPROFILEIMPORTTIME": "1"})

    imported = set(re.findall(r"^import time:.*\|\s+(\w+)$", server.log, re.MULTILINE))

    assert "fastapi" in imported
    assert imported.isdisjoint({"torch", "transformers", "sentence_transformers"})
