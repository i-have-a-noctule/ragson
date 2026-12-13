from pathlib import Path

import pytest
from pydantic import ValidationError

from ragson_server.application.evaluators.errors import (
    BuiltInEvaluatorReadOnlyError,
    EvaluatorNameTakenError,
    UnknownEvaluatorError,
)
from ragson_server.application.evaluators.schemas import EvaluatorChoice, EvaluatorWrite
from ragson_server.application.evaluators.service import EvaluatorLibraryService
from tests.conftest import connected_app_database
from tests.test_api_e2e import make_experiment_client

POLICY_NUMBER = EvaluatorWrite(
    name="Names the policy number",
    instruction="Passages:\n{{passages}}\nAnswer: {{answer}}",
    pass_criterion="The answer names the policy number from the passages.",
    fail_criterion="The answer names no policy number or a wrong one.",
)


@pytest.fixture
def library(tmp_path: Path) -> EvaluatorLibraryService:
    database = connected_app_database(tmp_path / "app.sqlite3")
    return EvaluatorLibraryService(store=database.evaluators)


def test_an_unknown_placeholder_is_refused_with_the_valid_names():
    with pytest.raises(ValidationError, match=r"questoin.*question"):
        EvaluatorWrite.model_validate({**POLICY_NUMBER.model_dump(), "instruction": "{{questoin}}"})


async def test_the_list_holds_the_built_ins_first_then_the_saved(library):
    await library.create(POLICY_NUMBER)

    listed = await library.list()

    assert [entry.evaluator_id for entry in listed.evaluators][:4] == [
        "concise",
        "same_language",
        "cites_a_source",
        "safe_refusal",
    ]
    assert listed.evaluators[-1].name == POLICY_NUMBER.name
    assert {variable.name for variable in listed.variables} >= {"question", "answer"}


async def test_a_name_is_unique_against_the_built_ins_too(library):
    with pytest.raises(EvaluatorNameTakenError):
        await library.create(POLICY_NUMBER.model_copy(update={"name": "CONCISE"}))


async def test_a_built_in_is_read_only(library):
    with pytest.raises(BuiltInEvaluatorReadOnlyError):
        await library.update("concise", POLICY_NUMBER)


async def test_an_experiment_keeps_a_versioned_copy_and_a_missing_one_is_refused(library):
    created = await library.create(POLICY_NUMBER)

    (built_in, saved) = await library.resolve(
        [
            EvaluatorChoice(source="built_in", evaluator_id="concise"),
            EvaluatorChoice(source="saved", evaluator_id=created.evaluator_id),
        ]
    )
    await library.delete(created.evaluator_id)

    assert len(built_in.version) == 12
    assert saved.instruction == POLICY_NUMBER.instruction
    assert created.evaluator_id.startswith("evl_")
    with pytest.raises(UnknownEvaluatorError):
        await library.resolve([EvaluatorChoice(source="saved", evaluator_id=created.evaluator_id)])


def test_the_evaluator_routes_create_read_and_batch_delete(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        listed = client.get("/evaluators")
        created = client.post("/evaluators", json=POLICY_NUMBER.model_dump())
        evaluator_id = created.json()["evaluator_id"]
        unknown = client.post(
            "/evaluators", json={**POLICY_NUMBER.model_dump(), "instruction": "{{questoin}}"}
        )
        built_in_edit = client.put("/evaluators/concise", json=POLICY_NUMBER.model_dump())
        deleted = client.post(
            "/evaluators/batch-delete",
            json={"evaluator_ids": [evaluator_id, "concise", "evl_missing"]},
        )
        missing = client.get(f"/evaluators/{evaluator_id}")

    assert len(listed.json()["evaluators"]) == 4
    assert created.status_code == 201, created.text
    assert unknown.status_code == 422
    assert built_in_edit.status_code == 409
    assert deleted.json()["deleted"] == [evaluator_id]
    assert [failure["id"] for failure in deleted.json()["failures"]] == ["concise", "evl_missing"]
    assert missing.status_code == 404


def test_the_trial_route_scores_samples_and_refuses_a_missing_experiment(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        samples = client.post(
            "/evaluators/trial",
            json={"evaluator": POLICY_NUMBER.model_dump(), "target": {"kind": "samples"}},
        )
        missing = client.post(
            "/evaluators/trial",
            json={
                "evaluator": POLICY_NUMBER.model_dump(),
                "target": {
                    "kind": "answer",
                    "experiment_id": "missing",
                    "case_id": "1",
                    "contender_id": "a",
                },
            },
        )

    assert samples.status_code == 200, samples.text
    assert len(samples.json()["results"]) == 2
    assert missing.status_code == 404, missing.text


async def test_a_rescore_keeps_the_stored_copy_of_an_evaluator_edited_or_deleted_since(library):
    created = await library.create(POLICY_NUMBER)
    choice = EvaluatorChoice(source="saved", evaluator_id=created.evaluator_id)
    (stored,) = await library.resolve([choice])
    await library.delete(created.evaluator_id)

    kept, added = await library.resolve(
        [choice, EvaluatorChoice(source="built_in", evaluator_id="concise")], kept=[stored]
    )

    assert kept == stored
    assert added.evaluator_id == "concise"
