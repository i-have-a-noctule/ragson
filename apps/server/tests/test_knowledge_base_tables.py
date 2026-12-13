import sqlite3
from contextlib import closing

from ragson_sdk.tables.extraction import asset_table_identifier
from ragson_server.application.knowledge_bases.tables import knowledge_base_tables_path
from tests.test_api_e2e import wait_for_index_builds
from tests.test_knowledge_base_drafts import (
    HANDBOOK_MARKDOWN,
    TRAVEL_EXPENSES_CSV,
    UPLOADED_ID,
    _client,
    _upload,
    _wait_for_draft,
)

ROWS_AS_TEXT_CHUNKING = {"chunker": "recursive", "tabular_strategy": "rows_as_text"}


async def _table_names(database) -> list[str]:
    with closing(sqlite3.connect(database)) as connection:
        rows = connection.execute("SELECT name FROM sqlite_schema WHERE type = 'table'")
        return sorted(name for (name,) in rows)


async def test_an_index_build_writes_the_tables_of_the_spreadsheets_outside_the_knowledge_base(
    tmp_path,
):
    client, harness = _client(tmp_path)
    tables_path = knowledge_base_tables_path(harness.settings, UPLOADED_ID)
    with client:
        _upload(
            client,
            UPLOADED_ID,
            [("handbook.md", HANDBOOK_MARKDOWN.encode()), ("travel.csv", TRAVEL_EXPENSES_CSV)],
        )
        assert _wait_for_draft(client, UPLOADED_ID)["status"] == "ready"
        assert client.post(f"/knowledge-bases/{UPLOADED_ID}/draft/publish").status_code == 200
        assert not tables_path.exists()

        assert client.post(f"/knowledge-bases/{UPLOADED_ID}/ingest").status_code == 200
        assert await _table_names(tables_path) == [asset_table_identifier("travel.csv")]

        rows_build = client.post(
            f"/knowledge-bases/{UPLOADED_ID}/indexes", json={"chunking": ROWS_AS_TEXT_CHUNKING}
        )
        assert rows_build.json()["index_id"] == "recursive-1000-200-rows"
        indexes = {index["index_id"]: index for index in wait_for_index_builds(client, UPLOADED_ID)}
        assert indexes["recursive-1000-200-rows"]["status"] == "ready"

        _upload(client, UPLOADED_ID, [("regions.csv", b"Region,Budget\nNorth,10\n")])
        assert _wait_for_draft(client, UPLOADED_ID)["status"] == "ready"
        assert client.post(f"/knowledge-bases/{UPLOADED_ID}/draft/publish").status_code == 200
        assert not tables_path.exists()

        knowledge_base_root = harness.settings.knowledge_bases_directory / UPLOADED_ID
        assert not list(knowledge_base_root.rglob("*.sqlite3"))
        assert client.delete(f"/knowledge-bases/{UPLOADED_ID}").status_code == 204
    assert not tables_path.exists()


async def test_a_missing_parse_is_converted_again_at_index_time(tmp_path):
    client, harness = _client(tmp_path)
    with client:
        _upload(client, UPLOADED_ID, [("travel.csv", TRAVEL_EXPENSES_CSV)])
        assert _wait_for_draft(client, UPLOADED_ID)["status"] == "ready"
        assert client.post(f"/knowledge-bases/{UPLOADED_ID}/draft/publish").status_code == 200
        parse = harness.settings.knowledge_bases_directory / UPLOADED_ID / ".parsed/travel.csv.md"
        parse.unlink()

        assert client.post(f"/knowledge-bases/{UPLOADED_ID}/ingest").status_code == 200
    assert parse.is_file()
    assert await _table_names(knowledge_base_tables_path(harness.settings, UPLOADED_ID)) == [
        asset_table_identifier("travel.csv")
    ]
