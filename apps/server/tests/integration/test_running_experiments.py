"""An experiment while it runs and after it ends.

Catches:
- a cancel that throws away the answers that the user already paid for
- a winner in an experiment whose contenders answered different questions
- one failed run that stops the other runs, or that shows no cause
- a local model that can not be downloaded and that takes the scores of the judge with it
- a re-score that asks the answer models again
- a resume that pays again for an answer whose evaluation is missing
- a re-score that fails and damages the scores that existed
- an experiment that says "running" for ever after the server dies
- a saved experiment that loses its report, or the steps of an answer, after a restart
- a server that keeps each finished experiment in its memory
- an experiment that the list shows as failed for a moment when its run ends during the read
- a new name that is lost because the experiment still ran
- a trial of a metric that scores the stored answer of another contender, or none
"""

from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from ragson_server.application.jobs.registry import JobRegistry
from ragson_server.application.jobs.schemas import (
    ExecutionTuning,
    Experiment,
    JobStatus,
)
from ragson_server.application.jobs.service import list_experiment_summaries, stored_experiment
from ragson_server.application.providers.role_schemas import ProviderSelections
from ragson_server.infrastructure.app_database.sql.app_database import SqlAppDatabase
from ragson_testkit.server import JsonObject, RunningServer
from ragson_testkit.waiting import wait_until
from ragson_testkit.wiremock import Lane

QUESTIONS: list[JsonObject] = [
    {"question": "How long does a refund take?", "expected_answer": "Five days."},
    {"question": "When does a refund arrive?", "expected_answer": "After five days."},
]


def completion(text: str) -> JsonObject:
    return {
        "id": "chat-1",
        "object": "chat.completion",
        "created": 1767000000,
        "model": "careful",
        "choices": [
            {
                "index": 0,
                "finish_reason": "stop",
                "message": {"role": "assistant", "content": text},
            }
        ],
        "usage": {"prompt_tokens": 20, "completion_tokens": 5, "total_tokens": 25},
    }


WRONG_ANSWER = completion("It takes two weeks.")
ANSWER = completion("It takes five days.")


@pytest.fixture
def lane(running_lane: Lane) -> Lane:
    return running_lane


@pytest.fixture
def server(request: pytest.FixtureRequest, running_server: RunningServer) -> RunningServer:
    needs_its_own = getattr(request, "param", None) == "private"
    return request.getfixturevalue("start_server")({}) if needs_its_own else running_server


stops_the_server = pytest.mark.parametrize("server", ["private"], indirect=True)


@pytest.fixture
def comparison(server: RunningServer, unique_name: Callable[[str], str]) -> dict[str, Any]:
    """Two contenders and two questions, one run after the other."""
    knowledge_base_id = unique_name("refunds")
    server.publish_documents(knowledge_base_id, {"refunds.md": "A refund takes five days."})
    server.build_index(knowledge_base_id)
    return {
        "knowledge_base": knowledge_base_id,
        "testset": server.create_testset(knowledge_base_id, QUESTIONS),
        "contenders": {"baseline": "careless", "challenger": "careful"},
        "max_concurrent_runs": 1,
    }


async def wait_for_saved_answers(server: RunningServer, experiment_id: str, count: int) -> None:
    """Reads the database, because the API answers from memory while the experiment runs."""
    app_database = SqlAppDatabase.for_sqlite(database_path=server.data_directory / "rag.sqlite3")
    await app_database.connect()

    async def are_saved() -> bool:
        return len((await app_database.experiments.get(experiment_id)).runs) >= count

    try:
        await wait_until(are_saved, waits_for=f"the save of answer {count}")
    finally:
        await app_database.close()


def report_of(server: RunningServer, experiment_id: str) -> dict[str, Any]:
    return server.client.get(f"/experiments/{experiment_id}/report").raise_for_status().json()


def run_statuses(experiment: dict[str, Any]) -> list[str]:
    return [run["status"] for case in experiment["cases"] for run in case["runs"]]


async def test_a_cancelled_experiment_keeps_its_answers_and_has_no_winner_until_a_re_score(
    server: RunningServer, lane: Lane, comparison: dict[str, Any]
):
    asked = len(lane.requests_to("chat/completions"))
    lane.answer_next("chat/completions", WRONG_ANSWER)
    lane.answer_next("chat/completions", ANSWER)
    lane.answer_next("chat/completions", ANSWER, delay_seconds=25)
    experiment_id = server.start_experiment(**comparison)
    await lane.wait_for_requests("chat/completions", asked + 3)

    server.client.post(f"/experiments/{experiment_id}/cancel").raise_for_status()

    cancelled: dict[str, Any] = server.settled_experiment(experiment_id)
    assert cancelled["status"] == "cancelled"
    assert run_statuses(cancelled) == ["done", "done", "cancelled", "cancelled"]
    assert report_of(server, experiment_id)["verdict"]["best_contender_id"] is None
    assert cancelled["scorecards"] == []

    server.client.post(f"/experiments/{experiment_id}/rescore").raise_for_status()

    rescored: dict[str, Any] = server.settled_experiment(experiment_id)
    assert len(rescored["scorecards"]) == 2
    assert report_of(server, experiment_id)["verdict"]["best_contender_id"] == "challenger"
    assert len(lane.requests_to("chat/completions")) == asked + 3


async def test_a_resume_evaluates_an_answer_that_a_cancel_left_without_a_score(
    server: RunningServer, lane: Lane, comparison: dict[str, Any]
):
    asked = len(lane.requests_to("chat/completions"))
    judged = len(lane.requests_to("systemone"))
    lane.answer_next("systemone", {}, delay_seconds=25)
    experiment_id = server.start_experiment(**comparison)
    await lane.wait_for_requests("systemone", judged + 1)
    server.client.post(f"/experiments/{experiment_id}/cancel").raise_for_status()

    server.client.post(f"/experiments/{experiment_id}/resume").raise_for_status()

    resumed: dict[str, Any] = server.settled_experiment(experiment_id)
    assert resumed["status"] == "completed"
    assert resumed["judge"]["judged_answer_count"] == 4
    assert len(lane.requests_to("chat/completions")) == asked + 4


async def test_one_failed_run_shows_its_cause_and_the_others_finish(
    server: RunningServer, lane: Lane, comparison: dict[str, Any]
):
    lane.fail_once("chat/completions", status=500)
    lane.fail_once("chat/completions", status=500)

    experiment: dict[str, Any] = server.run_experiment(**comparison)

    runs = [run for case in experiment["cases"] for run in case["runs"]]
    assert experiment["status"] == "completed"
    assert [run["status"] for run in runs].count("failed") == 1
    assert "one-time fault" in next(run["error"] for run in runs if run["status"] == "failed")
    assert report_of(server, experiment["experiment_id"])["progress"]["failed_runs"] == 1


def test_the_judge_still_picks_a_winner_when_the_hallucination_model_is_not_available(
    server: RunningServer, comparison: dict[str, Any]
):
    experiment: dict[str, Any] = server.run_experiment(
        **comparison, scoring={"hallucination_check": True}
    )

    first_run = experiment["cases"][0]["runs"][0]
    report = report_of(server, experiment["experiment_id"])
    assert experiment["status"] == "completed"
    assert report["verdict"]["best_contender_id"] == "challenger"
    assert "is not available locally" in first_run["evaluation"]["evaluation_errors"][0]


def test_a_re_score_reads_the_stored_answers_and_follows_the_new_switches(
    server: RunningServer, lane: Lane, comparison: dict[str, Any]
):
    experiment: dict[str, Any] = server.run_experiment(**comparison)
    experiment_id = experiment["experiment_id"]
    asked = len(lane.requests_to("chat/completions"))

    server.client.post(
        f"/experiments/{experiment_id}/rescore",
        json={"scoring": {"judge": False, "hallucination_check": False}},
    ).raise_for_status()

    rescored: dict[str, Any] = server.settled_experiment(experiment_id)
    assert rescored["scoring"]["judge"] is False
    assert report_of(server, experiment_id)["scoring_rule"] == "gates"
    assert len(lane.requests_to("chat/completions")) == asked


def test_a_failed_re_score_keeps_the_old_scores(
    server: RunningServer, lane: Lane, comparison: dict[str, Any]
):
    before: dict[str, Any] = server.run_experiment(**comparison)
    lane.fail_once("systemone", status=500)
    lane.fail_once("systemone", status=500)

    server.client.post(f"/experiments/{before['experiment_id']}/rescore").raise_for_status()

    after = server.settled_experiment(before["experiment_id"])
    assert after["status"] == "completed"
    assert after["rescore_error"]
    assert after["scorecards"] == before["scorecards"]
    assert report_of(server, before["experiment_id"])["verdict"]["best_contender_id"] == (
        "challenger"
    )


def test_a_new_name_shows_in_the_list_and_a_deleted_experiment_leaves_it(
    server: RunningServer, comparison: dict[str, Any]
):
    kept = server.run_experiment(**comparison)["experiment_id"]
    deleted = server.run_experiment(**comparison)["experiment_id"]

    server.client.patch(f"/experiments/{kept}", json={"name": "Refunds, round 2"})
    server.client.delete(f"/experiments/{deleted}").raise_for_status()

    names = {row["experiment_id"]: row["name"] for row in server.client.get("/experiments").json()}
    assert names[kept] == "Refunds, round 2"
    assert deleted not in names
    assert server.client.get(f"/experiments/{deleted}").status_code == 404


async def test_a_finished_experiment_is_read_from_the_database(
    server: RunningServer, comparison: dict[str, Any]
):
    finished = server.run_experiment(**comparison)["experiment_id"]
    rescored = server.run_experiment(**comparison)["experiment_id"]
    server.client.post(f"/experiments/{rescored}/rescore").raise_for_status()
    server.settled_experiment(str(rescored))
    app_database = SqlAppDatabase.for_sqlite(database_path=server.data_directory / "rag.sqlite3")
    await app_database.connect()

    await app_database.experiments.delete(str(finished))
    await app_database.experiments.delete(str(rescored))
    await app_database.close()

    assert server.client.get(f"/experiments/{finished}").status_code == 404
    assert server.client.get(f"/experiments/{rescored}").status_code == 404


async def test_a_run_that_ends_while_the_list_is_read_does_not_show_as_failed(tmp_path: Path):
    app_database = SqlAppDatabase.for_sqlite(database_path=tmp_path / "app.sqlite3")
    await app_database.connect()
    experiment = Experiment(
        experiment_id="e1",
        name="Refunds",
        testset_id="refunds",
        testset_name="Refunds",
        knowledge_base_id="refund_kb",
        contenders=[],
        provider_selections=ProviderSelections(),
        execution_tuning=ExecutionTuning(
            max_concurrent_runs=1,
            provider_max_attempts=1,
            request_timeout_seconds=30,
            random_seed=1,
        ),
        baseline_contender_id="baseline",
        correctness_judge_configured=False,
        cases=[],
        status=JobStatus.RUNNING,
    )
    await app_database.experiments.save(stored_experiment(experiment))
    registry: JobRegistry[Experiment] = JobRegistry()

    async def end_the_run() -> None:
        registry.forget("e1")

    # The task runs at the first request to the database, after the list started.
    registry.track(experiment, end_the_run())
    summaries = await list_experiment_summaries(registry, app_database.experiments, limit=5)
    await app_database.close()

    assert registry.tracked_jobs() == ()
    assert [(summary.experiment_id, summary.status) for summary in summaries] == [("e1", "running")]


async def test_a_new_name_given_during_the_run_stays_after_the_end(
    server: RunningServer, lane: Lane, comparison: dict[str, Any]
):
    asked = len(lane.requests_to("chat/completions"))
    lane.answer_next("chat/completions", ANSWER, delay_seconds=2)
    experiment_id = server.start_experiment(**comparison)
    await lane.wait_for_requests("chat/completions", asked + 1)

    server.client.patch(f"/experiments/{experiment_id}", json={"name": "Renamed in the run"})

    assert server.settled_experiment(experiment_id)["name"] == "Renamed in the run"


def test_a_trial_scores_the_stored_answer_of_the_chosen_contender(
    server: RunningServer, comparison: dict[str, Any]
):
    experiment: dict[str, Any] = server.run_experiment(**comparison)

    trial = server.client.post(
        "/evaluators/trial",
        json={
            "evaluator": {
                "name": "Right time",
                "instruction": "Does {{answer}} give the right time?",
                "pass_criterion": "It gives the right time.",
                "fail_criterion": "It gives another time.",
            },
            "target": {
                "kind": "answer",
                "experiment_id": experiment["experiment_id"],
                "case_id": experiment["cases"][1]["case"]["case_id"],
                "contender_id": "challenger",
            },
        },
    )

    [scored] = trial.raise_for_status().json()["results"]
    assert scored["question"] == "When does a refund arrive?"
    assert scored["answer"].startswith("Refunds take five days")


@stops_the_server
async def test_an_experiment_reads_as_failed_and_keeps_its_saved_answers_after_a_kill(
    server: RunningServer, lane: Lane, comparison: dict[str, Any]
):
    asked = len(lane.requests_to("chat/completions"))
    # The server saves the finished answers every five seconds.
    lane.answer_next("chat/completions", ANSWER)
    lane.answer_next("chat/completions", ANSWER, delay_seconds=6)
    lane.answer_next("chat/completions", ANSWER, delay_seconds=25)
    experiment_id = server.start_experiment(**comparison)
    await lane.wait_for_requests("chat/completions", asked + 3)
    await wait_for_saved_answers(server, experiment_id, 2)

    server.kill()
    server.restart()

    interrupted = server.client.get(f"/experiments/{experiment_id}").json()
    assert interrupted["status"] == "failed"
    assert run_statuses(interrupted) == ["done", "done", "failed", "failed"]
    assert interrupted["cases"][0]["runs"][0]["result"]["answer"] == "It takes five days."


@stops_the_server
def test_a_saved_experiment_keeps_its_report_and_its_audits_after_a_restart(
    server: RunningServer, comparison: dict[str, Any]
):
    experiment: dict[str, Any] = server.run_experiment(**comparison)
    path = f"/experiments/{experiment['experiment_id']}"
    second_case = experiment["cases"][1]["case"]["case_id"]
    audit_path = f"{path}/cases/{second_case}/runs/challenger/audit"
    report = server.client.get(f"{path}/report").json()
    audit = server.client.get(audit_path).json()

    server.restart()

    assert server.client.get(path).json()["cases"] == experiment["cases"]
    assert server.client.get(f"{path}/report").json() == report
    assert server.client.get(audit_path).json() == audit
    assert audit["answer"] == "Refunds take five days [policies/refunds.md]."
    assert len(audit["stages"]) == 4
