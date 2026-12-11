import pytest

from ragson_agent.mcp.errors import InvalidSweepError
from ragson_agent.mcp.parameter_sweep import sweep_contenders
from ragson_agent.mcp.schemas.experiments import ContenderInput


def run(contender_id: str, correctness: float | None, text: str = "passage") -> dict:
    return {
        "contender_id": contender_id,
        "status": "done",
        "evaluation": {
            "passed": True,
            "reference_metrics": {"correctness_probability": correctness},
        },
        "result": {
            "answer": f"answer of {contender_id}",
            "latency_ms": 120.0,
            "latency_breakdown": {"vector_search": 20.0},
            "token_usage": {"cost_usd": 0.001},
            "chunks": [{"concept_path": "policies/refunds.md", "text": text, "score": 0.9}],
        },
    }


def experiment_payload(case_count: int, status: str = "completed") -> dict:
    return {
        "experiment_id": "e1",
        "name": "Top k sweep",
        "status": status,
        "baseline_contender_id": "a",
        "correctness_judge_configured": True,
        "contenders": [
            {"contender_id": "a", "name": "Simple", "strategy": "simple", "index_id": "default"},
            {"contender_id": "b", "name": None, "strategy": "agentic", "index_id": "default"},
        ],
        "cases": [
            {
                "case": {"case_id": f"c{number}", "question": f"Q{number}", "expected_answer": "x"},
                "category": None,
                "runs": [run("a", 0.9), run("b", 0.1 if number % 2 else 0.9)],
            }
            for number in range(case_count)
        ],
    }


REPORT = {"status": "running", "progress": {"total_runs": 4, "finished_runs": 1, "failed_runs": 0}}


async def test_an_experiment_starts_with_its_baseline_and_both_urls(fake_api, mcp_client):
    fake_api.answer("POST", "/experiments", {"experiment_id": "e1", "status": "running"}, 202)
    fake_api.answer("GET", "/experiments/e1/report", REPORT)
    experiment = {
        "name": "Top k",
        "knowledge_base_id": "docs",
        "testset_id": "t1",
        "contenders": [
            {"contender_id": "a", "strategy": "simple", "parameters": {"top_k": 3}},
            {
                "contender_id": "b",
                "strategy": "hybrid_bm25",
                "query_enrichment": {"expansion": {}},
                "models": {"llm": {"connection_id": "openai", "model": "gpt-5-mini"}},
                "vector_store_connection_id": "env:qdrant",
            },
        ],
    }

    async with mcp_client as client:
        started = (
            await client.call_tool("create_experiment", {"experiment": experiment})
        ).structured_content

    body = fake_api.json_sent("POST", "/experiments")
    assert body["baseline_contender_id"] == "a"
    assert body["contenders"][0]["parameters"] == {"simple": {"top_k": 3}}
    assert body["contenders"][1]["query_enrichment"] == {"expansion": {}}
    assert body["contenders"][1]["providers"] == {
        "llm": {"connection_id": "openai", "model": "gpt-5-mini"}
    }
    assert "vector_store_connection_id" not in body["contenders"][0]
    assert body["contenders"][1]["vector_store_connection_id"] == "env:qdrant"
    assert started["run_count"] == 4
    assert started["tracking_url"] == "http://ui.test/experiments/e1?view=questions"
    assert started["results_url"] == "http://ui.test/experiments/e1?view=overview"


async def test_a_running_experiment_reports_its_progress(fake_api, mcp_client):
    fake_api.answer("GET", "/experiments/e1/report", REPORT)
    fake_api.answer("GET", "/experiments/e1", experiment_payload(2, status="running"))

    async with mcp_client as client:
        state = (
            await client.call_tool("get_experiment", {"experiment_id": "e1"})
        ).structured_content

    assert state["report"]["progress"]["finished_runs"] == 1
    assert [label["number"] for label in state["contenders"]] == [1, 2]
    assert state["next_step"] is not None


async def test_cases_come_in_pages_with_the_next_offset(fake_api, mcp_client):
    fake_api.answer("GET", "/experiments/e1", experiment_payload(200))

    async with mcp_client as client:
        first = (
            await client.call_tool("list_experiment_cases", {"experiment_id": "e1"})
        ).structured_content
        last = (
            await client.call_tool("list_experiment_cases", {"experiment_id": "e1", "offset": 180})
        ).structured_content
        disagreeing = (
            await client.call_tool(
                "list_experiment_cases", {"experiment_id": "e1", "case_filter": "disagree"}
            )
        ).structured_content

    assert (len(first["rows"]), first["total"], first["next_offset"]) == (20, 200, 20)
    assert last["next_offset"] is None
    assert disagreeing["total"] == 100


async def test_a_case_cuts_long_passages(fake_api, mcp_client):
    payload = experiment_payload(1)
    payload["cases"][0]["runs"][0] = run("a", 0.9, text="x" * 2_000)
    fake_api.answer("GET", "/experiments/e1", payload)

    async with mcp_client as client:
        detail = (
            await client.call_tool("get_experiment_case", {"experiment_id": "e1", "case_id": "c0"})
        ).structured_content

    passage = detail["answers"][0]["passages"][0]
    assert (len(passage["text"]), passage["truncated"]) == (1_500, True)
    assert detail["answers"][0]["verdict"] == "correct"
    assert detail["ui_url"] == "http://ui.test/experiments/e1?view=questions&question=c0"


async def test_a_sweep_makes_one_contender_per_value(fake_api, mcp_client):
    fake_api.answer("POST", "/experiments", {"experiment_id": "e1", "status": "running"}, 202)
    fake_api.answer("GET", "/experiments/e1/report", REPORT)

    async with mcp_client as client:
        await client.call_tool(
            "create_parameter_sweep",
            {
                "name": "Top k",
                "knowledge_base_id": "docs",
                "testset_id": "t1",
                "baseline": {"contender_id": "base", "strategy": "simple"},
                "parameter": "top_k",
                "sweep_values": [3, 5, 8],
            },
        )

    contenders = fake_api.json_sent("POST", "/experiments")["contenders"]
    assert [contender["name"] for contender in contenders] == [
        "top_k = 3",
        "top_k = 5",
        "top_k = 8",
    ]
    assert [contender["parameters"] for contender in contenders] == [
        {"simple": {"top_k": 3}},
        {"simple": {"top_k": 5}},
        {"simple": {"top_k": 8}},
    ]


def test_a_sweep_of_an_enrichment_setting_turns_the_technique_on():
    baseline = ContenderInput(contender_id="base", strategy="hybrid_bm25")

    contenders = sweep_contenders(baseline, "query_enrichment.expansion.query_count", [2, 4])

    assert [contender.query_enrichment for contender in contenders] == [
        {"expansion": {"query_count": 2}},
        {"expansion": {"query_count": 4}},
    ]
    with pytest.raises(InvalidSweepError):
        sweep_contenders(baseline, "query_enrichment.expansion", [2, 4])
    with pytest.raises(InvalidSweepError):
        sweep_contenders(baseline, "top_k", [3, 3])


async def test_a_question_returns_the_answer_and_its_stage_times(fake_api, mcp_client):
    fake_api.answer(
        "POST",
        "/rag/execute",
        run("a", 0.9)["result"] | {"model": "gpt-5-mini", "enrichment": None},
    )

    async with mcp_client as client:
        answer = (
            await client.call_tool(
                "ask_question",
                {
                    "question": "How long is the refund window?",
                    "knowledge_base_id": "docs",
                    "strategy": "simple",
                    "parameters": {"top_k": 3},
                },
            )
        ).structured_content

    assert fake_api.json_sent("POST", "/rag/execute")["parameters"] == {"simple": {"top_k": 3}}
    assert answer["stage_latency_ms"] == {"vector_search": 20.0}
    assert answer["cost_usd"] == 0.001
