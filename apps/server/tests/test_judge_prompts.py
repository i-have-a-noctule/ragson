from pathlib import Path

from fastapi.testclient import TestClient

from ragson_sdk.evaluation.evaluators.decision_answer_judge import (
    JUDGE_QUESTIONS,
    default_judge_prompt,
)
from ragson_server.application.infrastructure.app_data import copy_app_data
from ragson_server.application.judge_prompts.schemas import JudgePromptWrite
from ragson_server.application.judge_prompts.service import JudgePromptService
from ragson_server.infrastructure.app_database.sql.app_database import SqlAppDatabase
from tests.conftest import connected_app_database
from tests.test_api_e2e import make_experiment_client, run_demo_experiment, wait_for_experiment

EDIT = {
    "instructions": "Does `answer` name the policy of `expected_answer`?",
    "pass_criterion": "It names the policy.",
    "fail_criterion": "It names no policy.",
}
CORRECTNESS_PATH = "/evaluators/judge/correctness_probability"


def database(path: Path) -> SqlAppDatabase:
    return connected_app_database(path)


def default_write() -> JudgePromptWrite:
    default = default_judge_prompt("correctness_probability")
    return JudgePromptWrite(**default.model_dump(exclude={"criterion"}))


def saved_prompt(client: TestClient) -> dict:
    return client.get("/evaluators/judge").json()[0]


async def test_a_saved_judge_prompt_is_listed_and_a_restore_brings_the_default_back(tmp_path):
    client, _ = make_experiment_client(tmp_path)
    with client:
        listed = client.get("/evaluators/judge").json()
        saved = client.put(CORRECTNESS_PATH, json=EDIT)
        after_save = saved_prompt(client)
        restored = client.delete(CORRECTNESS_PATH).json()
        unknown = client.put("/evaluators/judge/politeness", json=EDIT)
        blank = client.put(CORRECTNESS_PATH, json={**EDIT, "instructions": "  "})

    assert [entry["criterion"] for entry in listed] == list(JUDGE_QUESTIONS)
    assert not any(entry["is_edited"] for entry in listed)
    assert saved.status_code == 200, saved.text
    assert after_save == saved.json()
    assert after_save["is_edited"] is True
    assert after_save["instructions"] == EDIT["instructions"]
    assert after_save["default"]["instructions"] == listed[0]["instructions"]
    assert restored == listed[0]
    assert (unknown.status_code, blank.status_code) == (422, 422)


async def test_an_edit_that_equals_the_default_is_not_an_edit(tmp_path):
    service = JudgePromptService(store=database(tmp_path / "app.sqlite3").judge_prompts)
    await service.save("correctness_probability", JudgePromptWrite(**EDIT))

    entry = await service.save("correctness_probability", default_write())

    assert entry.is_edited is False
    assert await service.edited() == ()


async def test_a_database_copy_keeps_the_edited_judge_prompts(tmp_path):
    source = database(tmp_path / "source.sqlite3")
    target = database(tmp_path / "target.sqlite3")
    await JudgePromptService(store=source.judge_prompts).save(
        "question_relevance", JudgePromptWrite(**EDIT)
    )

    counts = await copy_app_data(source, target)

    assert counts.judge_prompts_copied == 1
    assert await target.judge_prompts.list_all() == await source.judge_prompts.list_all()


def test_an_experiment_keeps_the_prompts_it_was_judged_with_until_a_rescore(tmp_path):
    client, harness = make_experiment_client(tmp_path)
    with client:
        experiment = run_demo_experiment(client)
        experiment_path = f"/experiments/{experiment['experiment_id']}"
        client.put(CORRECTNESS_PATH, json=EDIT)
        before_rescore = client.get(experiment_path).json()
        client.post(f"{experiment_path}/rescore")
        rescored = wait_for_experiment(client, experiment["experiment_id"])

    assert experiment["judge_prompts"] == before_rescore["judge_prompts"] == []
    assert [prompt["instructions"] for prompt in rescored["judge_prompts"]] == [
        EDIT["instructions"]
    ]
    assert rescored["judge"]["prompt_version"] != experiment["judge"]["prompt_version"]
    asked_in_rescore = harness.answer_judge.calls[-1].prompts
    assert [prompt.criterion for prompt in asked_in_rescore] == ["correctness_probability"]
