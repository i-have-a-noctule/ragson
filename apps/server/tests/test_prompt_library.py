import os
from pathlib import Path

import pytest

from ragson_server.application.infrastructure.app_data import copy_app_data
from ragson_server.application.prompts.errors import (
    BuiltInPromptReadOnlyError,
    PromptNameTakenError,
    UnknownAnswerApproachError,
)
from ragson_server.application.prompts.schemas import AnswerApproachChoice, PromptWrite
from ragson_server.application.prompts.service import PromptLibraryService
from ragson_server.infrastructure.app_database.sql.app_database import SqlAppDatabase
from tests.conftest import connected_app_database
from tests.test_api_e2e import make_experiment_client

LEGAL_TONE = PromptWrite(
    name="Legal tone", description="Like a contract clerk.", text="Answer like a contract clerk."
)
# Set to a PostgreSQL URL (a scratch database) to run the store tests on PostgreSQL too.
POSTGRES_TEST_URL = os.environ.get("RAG_TEST_POSTGRES_URL")


def sqlite_library(tmp_path: Path) -> PromptLibraryService:
    database = connected_app_database(tmp_path / "app.sqlite3")
    return PromptLibraryService(store=database.prompts)


async def postgres_library() -> PromptLibraryService:
    assert POSTGRES_TEST_URL is not None
    database = SqlAppDatabase.for_postgres(database_url=POSTGRES_TEST_URL)
    await database.connect()
    for saved in await database.prompts.list_all():
        await database.prompts.delete(saved.prompt_id)
    return PromptLibraryService(store=database.prompts)


@pytest.fixture(params=["sqlite", "postgres"])
async def library(request: pytest.FixtureRequest, tmp_path: Path) -> PromptLibraryService:
    if request.param == "sqlite":
        return sqlite_library(tmp_path)
    if POSTGRES_TEST_URL is None:
        pytest.skip("RAG_TEST_POSTGRES_URL is not set")
    return await postgres_library()


async def test_the_list_holds_the_built_ins_first_then_the_saved_by_name(library):
    await library.create(PromptWrite(name="Zeta", text="z"))
    await library.create(LEGAL_TONE)

    names = [entry.name for entry in (await library.list()).prompts]

    assert names == ["Direct", "Quote first", "Reason first", "Legal tone", "Zeta"]


async def test_a_saved_prompt_is_edited_and_its_name_stays_unique(library):
    created = await library.create(LEGAL_TONE)

    updated = await library.update(
        created.prompt_id, LEGAL_TONE.model_copy(update={"text": "Answer like a judge."})
    )

    assert created.prompt_id.startswith("prm_")
    assert updated.text == "Answer like a judge."
    with pytest.raises(PromptNameTakenError):
        await library.create(LEGAL_TONE)
    with pytest.raises(PromptNameTakenError):
        await library.create(PromptWrite(name="quote first", text="x"))


async def test_a_built_in_is_read_only_and_renders_every_answer_prompt(library):
    with pytest.raises(BuiltInPromptReadOnlyError):
        await library.update("quote_first", LEGAL_TONE)

    detail = await library.detail("quote_first")

    assert len(detail.rendered) == 6
    assert all(detail.text in rendered.instruction for rendered in detail.rendered)


async def test_a_contender_keeps_a_copy_and_a_missing_approach_is_refused(library):
    created = await library.create(LEGAL_TONE)

    copy = await library.resolve(
        AnswerApproachChoice(source="saved", approach_id=created.prompt_id)
    )
    await library.delete(created.prompt_id)

    assert copy.text == LEGAL_TONE.text
    assert (await library.resolve(None)).approach_id == "direct"
    with pytest.raises(UnknownAnswerApproachError):
        await library.resolve(AnswerApproachChoice(source="saved", approach_id=created.prompt_id))


def test_the_prompt_routes_create_read_and_batch_delete(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        created = client.post("/prompts", json=LEGAL_TONE.model_dump())
        prompt_id = created.json()["prompt_id"]
        detail = client.get(f"/prompts/{prompt_id}")
        built_in_edit = client.put("/prompts/direct", json=LEGAL_TONE.model_dump())
        blank_name = client.post("/prompts", json={"name": "  ", "text": "x"})
        deleted = client.post(
            "/prompts/batch-delete", json={"prompt_ids": [prompt_id, "direct", "prm_missing"]}
        )
        missing = client.get(f"/prompts/{prompt_id}")

    assert created.status_code == 201, created.text
    assert detail.json()["rendered"][0]["prompt_name"] == "answer.generate"
    assert built_in_edit.status_code == 409
    assert blank_name.status_code == 422
    assert deleted.json()["deleted"] == [prompt_id]
    assert [failure["id"] for failure in deleted.json()["failures"]] == ["direct", "prm_missing"]
    assert missing.status_code == 404


async def test_a_database_copy_keeps_the_saved_prompts(tmp_path):
    source = connected_app_database(tmp_path / "source.sqlite3")
    target = connected_app_database(tmp_path / "target.sqlite3")
    await PromptLibraryService(store=source.prompts).create(LEGAL_TONE)

    counts = await copy_app_data(source, target)

    assert counts.prompts_copied == 1
    assert [prompt.name for prompt in await target.prompts.list_all()] == ["Legal tone"]


async def test_a_name_differing_only_in_case_is_taken(library):
    await library.create(LEGAL_TONE)

    with pytest.raises(PromptNameTakenError):
        await library.create(PromptWrite(name="LEGAL TONE", text="x"))
