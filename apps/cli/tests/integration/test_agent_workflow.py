"""The work of a coding agent, from the documents to the winner, on the real server.

Catches:
- a tool that sends a request which the server refuses
- a result that names the wrong winner, or hides why a contender lost
- an entity graph of the agent that still pays a language model
- a metric that the agent pays for and can not read
- a job that the agent can not follow to its end
"""

from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from ragson_testkit.server import RunningServer
from ragson_testkit.waiting import wait_until
from ragson_testkit.wiremock import Lane

PROVIDER = "env:openai_compatible"
CASES = [{"question": "How long does a refund take?", "expected_answer": "Five days."}]
CONTENDERS = [
    {
        "contender_id": "baseline",
        "strategy": "simple",
        "models": {"llm": {"connection_id": PROVIDER, "model": "careless"}},
    },
    {
        "contender_id": "challenger",
        "strategy": "simple",
        "models": {"llm": {"connection_id": PROVIDER, "model": "careful"}},
    },
]


@pytest.fixture
def lane(running_lane: Lane) -> Lane:
    return running_lane


@pytest.fixture
async def index(agent: Any, unique_name: Callable[[str], str]) -> dict[str, Any]:
    """A knowledge base that the agent made, named as the graph tools name its index."""
    knowledge_base_id = unique_name("refunds")
    await agent.publish(
        knowledge_base_id,
        {
            "refunds.md": "# Refunds\n\nA refund takes five days.",
            "shipping.md": "# Shipping\n\nShipping costs four euros.",
        },
    )
    built = await agent.build_index(knowledge_base_id)
    return {
        "knowledge_base_id": knowledge_base_id,
        "index_id": built["index_id"],
        "embedding_model": built["embedding_model"],
        "vector_store_connection_id": built["vector_store_connection_id"],
    }


@pytest.fixture
async def comparison(agent: Any, index: dict[str, Any]) -> dict[str, Any]:
    testset = await agent.call(
        "create_testset",
        name="Refund questions",
        knowledge_base_id=index["knowledge_base_id"],
        source={"kind": "cases", "cases": CASES},
    )
    return {
        "name": "Two models",
        "knowledge_base_id": index["knowledge_base_id"],
        "testset_id": testset["testset_id"],
        "contenders": CONTENDERS,
    }


async def test_the_status_names_the_models_and_the_files_after_the_user_creates_the_admin(
    agent_of: Callable[[RunningServer], Any],
    start_server: Callable[..., RunningServer],
    tmp_path: Path,
):
    (tmp_path / "refunds.md").write_text("A refund takes five days.")
    server = start_server({})
    async with agent_of(server) as agent:
        before = await agent.call("get_status")
        server.create_admin(username="admin", password="correct horse battery staple")

        status = await agent.call("get_status", catalog=["architectures"])

    assert before["setup_required"] is True
    assert "setup link" in before["next_steps"][0]

    assert (status["reachable"], status["health"]["status"]) == (True, "ok")
    assert "topic-embedding" in str(status["role_defaults"])
    assert [file["path"] for file in status["inbox_files"]] == ["refunds.md"]
    assert "hybrid_bm25_rerank" in str(status["catalog"])


async def test_an_agent_compares_two_models_and_reads_the_winner_and_the_cause(
    agent: Any, comparison: dict[str, Any]
):
    job = await agent.call("create_experiment", experiment=comparison)
    experiment_id = job["job_id"]

    result = await agent.finished("get_experiment", experiment_id=experiment_id)

    assert result["report"]["verdict"]["best_contender_id"] == "challenger"
    page = await agent.call("get_experiment", experiment_id=experiment_id, case_filter="disagree")
    assert page["rows"][0]["verdicts"] == {"baseline": "wrong", "challenger": "correct"}
    case_id = page["rows"][0]["case_id"]
    case = await agent.call("get_experiment", experiment_id=experiment_id, case_id=case_id)
    assert "two weeks" in case["answers"][0]["answer"]
    audit = await agent.call(
        "get_experiment", experiment_id=experiment_id, case_id=case_id, contender="challenger"
    )
    assert "five days" in str(audit["stages"])


async def test_a_client_that_supports_tasks_gets_the_finished_experiment(
    agent_with_tasks: Any, comparison: dict[str, Any]
):
    job = await agent_with_tasks.call("create_experiment", experiment=comparison)

    assert (job["status"], job["is_finished"]) == ("completed", True)


async def test_a_sweep_makes_one_contender_for_each_value(agent: Any, comparison: dict[str, Any]):
    one_contender = {**comparison, "contenders": CONTENDERS[1:]}

    job = await agent.call(
        "create_experiment",
        experiment=one_contender,
        sweep={"parameter": "top_k", "values": [1, 2]},
    )
    result = await agent.finished("get_experiment", experiment_id=job["job_id"])

    assert result["status"] == "completed"
    assert len(result["contenders"]) == 2
    assert result["report"]["progress"]["finished_runs"] == 2


async def test_a_metric_of_the_agent_scores_the_stored_answers_again(
    agent: Any, lane: Lane, comparison: dict[str, Any]
):
    job = await agent.call("create_experiment", experiment=comparison)
    await agent.finished("get_experiment", experiment_id=job["job_id"])
    answers_paid = len(lane.requests_to("chat/completions"))
    metric = await agent.call(
        "save_evaluator",
        evaluator={
            "name": "Names a time",
            "instruction": "Does {{answer}} name a time?",
            "pass_criterion": "It names a time.",
            "fail_criterion": "It names no time.",
        },
    )

    await agent.call(
        "rescore_experiment", experiment_id=job["job_id"], evaluator_ids=[metric["evaluator_id"]]
    )
    await agent.finished("get_experiment", experiment_id=job["job_id"])

    page = await agent.call("get_experiment", experiment_id=job["job_id"], case_filter="all")
    case = await agent.call(
        "get_experiment", experiment_id=job["job_id"], case_id=page["rows"][0]["case_id"]
    )
    assert case["answers"][1]["evaluator_scores"] == {f"custom:{metric['evaluator_id']}": 0.95}
    assert len(lane.requests_to("chat/completions")) == answers_paid


async def test_an_agent_stops_an_experiment_that_it_started(
    agent: Any, lane: Lane, comparison: dict[str, Any]
):
    asked = len(lane.requests_to("chat/completions"))
    lane.answer_next("chat/completions", {"error": {"message": "late"}}, delay_seconds=25)

    job = await agent.call("create_experiment", experiment=comparison)
    await lane.wait_for_requests("chat/completions", asked + 1)
    stopped = await agent.call("cancel_experiment", experiment_id=job["job_id"])

    assert (stopped["status"], stopped["is_finished"]) == ("cancelled", True)


async def test_a_question_returns_the_answer_and_its_passages(agent: Any, index: dict[str, Any]):
    answer = await agent.call(
        "ask_question",
        question="How long does a refund take?",
        knowledge_base_id=index["knowledge_base_id"],
        strategy="simple",
    )

    assert "five days" in answer["answer"]
    assert "A refund takes five days." in str(answer["passages"][0])


async def test_a_preview_shows_the_chunks_before_the_build(agent: Any, index: dict[str, Any]):
    preview = await agent.call(
        "preview_chunking",
        knowledge_base_id=index["knowledge_base_id"],
        chunking={"chunker": "whole_doc"},
    )

    assert "A refund takes five days." in str(preview)


async def test_an_agent_corrects_a_testset(agent: Any, comparison: dict[str, Any]):
    testset_id = comparison["testset_id"]
    before = await agent.call("get_testset", testset_id=testset_id)

    await agent.call(
        "edit_testset",
        testset_id=testset_id,
        edit={
            "name": "Corrected questions",
            "upsert_cases": [
                {"question": "What does shipping cost?", "expected_answer": "Four euros."}
            ],
            "delete_case_ids": [before["cases"][0]["case_id"]],
        },
    )

    after = await agent.call("get_testset", testset_id=testset_id)
    assert after["name"] == "Corrected questions"
    assert [case["question"] for case in after["cases"]] == ["What does shipping cost?"]


async def test_an_agent_finds_the_facts_so_the_graph_pays_no_language_model(
    agent: Any, lane: Lane, index: dict[str, Any]
):
    asked = len(lane.requests_to("chat/completions"))
    batch = await agent.call("get_entity_graph_batch", index=index)
    receipt = await agent.call(
        "save_entity_graph_batch",
        index=index,
        batch_id=batch["batch_id"],
        extractions=[
            {
                "chunk_key": chunk["chunk_key"],
                "entities": [chunk["title"], "customer"],
                "facts": [[chunk["title"], "helps", "customer"]],
            }
            for chunk in batch["chunks"]
        ],
    )
    await agent.call("build_entity_graph", index=index)
    graphs: list[dict[str, Any]] = []

    async def is_built() -> bool:
        detail = await agent.call(
            "get_knowledge_base", knowledge_base_id=index["knowledge_base_id"]
        )
        graphs.append(detail["indexes"][0]["entity_graph"])
        return graphs[-1]["status"] == "ready"

    await wait_until(is_built, waits_for="the entity graph")

    assert (receipt["saved"], receipt["rejected"], receipt["remaining"]) == (2, [], 0)
    assert (graphs[-1]["entities"], graphs[-1]["facts"]) == (3, 2)
    assert len(lane.requests_to("chat/completions")) == asked
