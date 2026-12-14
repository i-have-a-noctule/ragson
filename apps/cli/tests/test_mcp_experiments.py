import httpx
import pytest

from ragson_cli.mcp.errors import InvalidSweepError
from ragson_cli.mcp.parameter_sweep import sweep_contenders
from ragson_cli.mcp.schemas.experiments import ContenderInput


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


async def test_an_experiment_outside_a_task_returns_its_job_at_once(fake_api, legacy_client):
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

    async with legacy_client as client:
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
    assert (started["job_id"], started["is_finished"]) == ("e1", False)
    assert started["progress"]["total"] == 4
    assert started["ui_url"] == "http://ui.test/experiments/e1?view=questions"


async def test_a_running_experiment_reports_its_progress(fake_api, mcp_client):
    fake_api.answer("GET", "/experiments/e1/report", REPORT)
    fake_api.answer("GET", "/experiments/e1", experiment_payload(2, status="running"))

    async with mcp_client as client:
        state = (
            await client.call_tool("get_experiment", {"experiment_id": "e1"})
        ).structured_content["result"]

    assert state["report"]["progress"]["finished_runs"] == 1
    assert [label["number"] for label in state["contenders"]] == [1, 2]
    assert state["next_step"] is not None


async def test_cases_come_in_pages_with_the_next_offset(fake_api, mcp_client):
    fake_api.answer("GET", "/experiments/e1", experiment_payload(200))

    async with mcp_client as client:
        first = (
            await client.call_tool("get_experiment", {"experiment_id": "e1", "case_filter": "all"})
        ).structured_content["result"]
        last = (
            await client.call_tool(
                "get_experiment", {"experiment_id": "e1", "case_filter": "all", "offset": 180}
            )
        ).structured_content["result"]
        disagreeing = (
            await client.call_tool(
                "get_experiment", {"experiment_id": "e1", "case_filter": "disagree"}
            )
        ).structured_content["result"]

    assert (len(first["rows"]), first["total"], first["next_offset"]) == (20, 200, 20)
    assert last["next_offset"] is None
    assert disagreeing["total"] == 100


async def test_a_case_cuts_long_passages(fake_api, mcp_client):
    payload = experiment_payload(1)
    payload["cases"][0]["runs"][0] = run("a", 0.9, text="x" * 2_000)
    fake_api.answer("GET", "/experiments/e1", payload)

    async with mcp_client as client:
        detail = (
            await client.call_tool("get_experiment", {"experiment_id": "e1", "case_id": "c0"})
        ).structured_content["result"]

    passage = detail["answers"][0]["passages"][0]
    assert (len(passage["text"]), passage["truncated"]) == (1_500, True)
    assert detail["answers"][0]["verdict"] == "correct"
    assert detail["ui_url"] == "http://ui.test/experiments/e1?view=questions&question=c0"


async def test_a_sweep_makes_one_contender_per_value(fake_api, legacy_client):
    fake_api.answer("POST", "/experiments", {"experiment_id": "e1", "status": "running"}, 202)
    fake_api.answer("GET", "/experiments/e1/report", REPORT)

    async with legacy_client as client:
        await client.call_tool(
            "create_experiment",
            {
                "experiment": {
                    "name": "Top k",
                    "knowledge_base_id": "docs",
                    "testset_id": "t1",
                    "contenders": [{"contender_id": "base", "strategy": "simple"}],
                    "baseline_contender_id": "base",
                },
                "sweep": {"parameter": "top_k", "values": [3, 5, 8]},
            },
        )
        two_baselines = await client.call_tool(
            "create_experiment",
            {
                "experiment": {
                    "name": "Top k",
                    "knowledge_base_id": "docs",
                    "testset_id": "t1",
                    "contenders": [
                        {"contender_id": "a", "strategy": "simple"},
                        {"contender_id": "b", "strategy": "agentic"},
                    ],
                },
                "sweep": {"parameter": "top_k", "values": [3, 5]},
            },
            raise_on_error=False,
        )

    body = fake_api.json_sent("POST", "/experiments")
    contenders = body["contenders"]
    assert body["baseline_contender_id"] == contenders[0]["contender_id"]
    assert two_baselines.is_error
    assert "exactly one baseline contender" in two_baselines.content[0].text
    assert len(fake_api.sent("POST", "/experiments")) == 1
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
        run("a", 0.9)["result"]
        | {
            "model": "gpt-5-mini",
            "enrichment": None,
            "audit": [
                {"kind": "query", "step": "query", "search_queries": ["refund window"]},
                {"kind": "answer", "step": "answer.synthesize", "answer": "answer of a"},
            ],
        },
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
    assert [stage["stage"] for stage in answer["stages"]] == ["query", "answer"]


AUDIT = {
    "experiment_id": "e1",
    "case_id": "c0",
    "question": "Q0",
    "expected_answer": "x",
    "contender_id": "a",
    "contender_name": "Simple",
    "strategy": "simple",
    "status": "done",
    "error": None,
    "answer": "answer of a",
    "correctness": 0.9,
    "stages": [
        {"kind": "query", "step": "query", "search_queries": ["Q0"]},
        {
            "kind": "rerank",
            "step": "rerank.cross_encoder",
            "latency_ms": 84.0,
            "passages": [
                {
                    "chunk_id": f"chunk{rank}",
                    "concept_path": f"policies/doc{rank}.md",
                    "rank": rank,
                    "previous_rank": rank + 1,
                    "score": 0.5,
                    "kept": rank <= 5,
                    "text": "x" * 400,
                }
                for rank in range(1, 21)
            ],
            "dropped": [
                {
                    "chunk_id": "blog",
                    "concept_path": "blog/2021.md",
                    "reason": "below_minimum_score",
                    "score": 0.12,
                }
            ],
        },
        {
            "kind": "prompt",
            "step": "answer.generate",
            "prompt": {"prompt_name": "answer.generate", "prompt_version": "3f9a", "data": "Q"},
        },
        {"kind": "answer", "step": "answer.synthesize", "answer": "answer of a"},
    ],
}


async def test_the_audit_of_a_run_finds_the_contender_by_name_and_stays_small(fake_api, mcp_client):
    fake_api.answer("GET", "/experiments/e1", experiment_payload(1))
    fake_api.answer("GET", "/experiments/e1/cases/c0/runs/a/audit", AUDIT)

    async with mcp_client as client:
        result = await client.call_tool(
            "get_experiment", {"experiment_id": "e1", "case_id": "c0", "contender": "Simple"}
        )

    audit = result.structured_content["result"]
    rerank = audit["stages"][1]
    assert [stage["stage"] for stage in audit["stages"]] == ["query", "rerank", "prompt", "answer"]
    assert rerank["passages"][0].startswith("#1 (was #2) policies/doc1.md score 0.50 kept: ")
    assert rerank["dropped"] == ["blog/2021.md below_minimum_score score 0.12"]
    assert len(result.content[0].text.encode()) < 8 * 1024
    assert audit["ui_url"] == "http://ui.test/experiments/e1/cases/c0?contender=a"


async def test_an_unknown_contender_lists_the_contenders(fake_api, mcp_client):
    fake_api.answer("GET", "/experiments/e1", experiment_payload(1))

    async with mcp_client as client:
        result = await client.call_tool(
            "get_experiment",
            {"experiment_id": "e1", "case_id": "c0", "contender": "Missing"},
            raise_on_error=False,
        )

    assert result.is_error
    assert "Simple, b" in result.content[0].text


async def test_an_audit_without_a_case_names_the_missing_argument(fake_api, mcp_client):
    fake_api.answer("GET", "/experiments/e1", experiment_payload(1))

    async with mcp_client as client:
        result = await client.call_tool(
            "get_experiment",
            {"experiment_id": "e1", "contender": "Simple"},
            raise_on_error=False,
        )

    assert result.is_error
    assert "pass case_id" in result.content[0].text


async def test_an_experiment_is_read_as_a_duel_or_beside_a_second_one(fake_api, mcp_client):
    fake_api.answer("GET", "/experiments/e1/duel", {"cases": []})
    fake_api.answer("GET", "/experiments/e1/comparison", {"scorecards": []})

    async with mcp_client as client:
        duel = (
            await client.call_tool("get_experiment", {"experiment_id": "e1", "duel": ["a", "b"]})
        ).structured_content["result"]
        comparison = (
            await client.call_tool(
                "get_experiment", {"experiment_id": "e1", "with_experiment_id": "e0"}
            )
        ).structured_content["result"]
        incomplete = await client.call_tool(
            "get_experiment", {"experiment_id": "e1", "duel": ["a"]}, raise_on_error=False
        )
        two_views = await client.call_tool(
            "get_experiment",
            {"experiment_id": "e1", "duel": ["a", "b"], "with_experiment_id": "e0"},
            raise_on_error=False,
        )

    duel_request = fake_api.sent("GET", "/experiments/e1/duel")[0]
    assert duel["ui_url"] == "http://ui.test/experiments/e1?view=overview&duel=a~b"
    assert duel_request.url.params["second_contender_id"] == "b"
    assert comparison["result"] == {"scorecards": []}
    assert (
        fake_api.sent("GET", "/experiments/e1/comparison")[0].url.params["baseline_experiment_id"]
        == "e0"
    )
    assert incomplete.is_error
    assert two_views.is_error
    assert "choose one view per call" in two_views.content[0].text


async def test_a_running_experiment_is_a_job_with_its_run_progress(fake_api, legacy_client):
    fake_api.answer("POST", "/experiments", {"experiment_id": "e1", "status": "running"}, 202)
    fake_api.answer("GET", "/experiments/e1/report", REPORT)
    experiment = {
        "name": "Top k",
        "knowledge_base_id": "docs",
        "testset_id": "t1",
        "contenders": [{"contender_id": "a", "strategy": "simple"}],
    }

    async with legacy_client as client:
        job = (
            await client.call_tool("create_experiment", {"experiment": experiment})
        ).structured_content

    assert (job["status"], job["is_finished"]) == ("running", False)
    assert job["progress"] == {"step": "runs", "done": 1, "total": 4}
    assert job["ui_url"] == "http://ui.test/experiments/e1?view=questions"
    assert job["next_step"].startswith("Call get_experiment with this experiment_id")


async def test_an_experiment_in_a_task_waits_for_the_finished_job(fake_api, mcp_client):
    reports = iter(
        [
            REPORT,
            REPORT | {"progress": {"total_runs": 4, "finished_runs": 3, "failed_runs": 0}},
            REPORT | {"status": "completed", "progress": {"total_runs": 4, "finished_runs": 4}},
        ]
    )
    fake_api.answer("POST", "/experiments", {"experiment_id": "e1", "status": "running"}, 202)
    fake_api.routes[("GET", "/experiments/e1/report")] = lambda _: httpx.Response(
        200, json=next(reports)
    )
    experiment = {
        "name": "Top k",
        "knowledge_base_id": "docs",
        "testset_id": "t1",
        "contenders": [{"contender_id": "a", "strategy": "simple"}],
    }
    async with mcp_client as client:
        finished = (
            await client.call_tool("create_experiment", {"experiment": experiment})
        ).structured_content

    assert (finished["status"], finished["is_finished"]) == ("completed", True)
    assert finished["ui_url"] == "http://ui.test/experiments/e1?view=overview"
    assert len(fake_api.sent("POST", "/experiments")) == 1


async def test_a_cancel_returns_the_settled_job(fake_api, mcp_client):
    fake_api.answer("POST", "/experiments/e1/cancel", {"experiment_id": "e1"})
    fake_api.answer("GET", "/experiments/e1/report", REPORT | {"status": "cancelled"})

    async with mcp_client as client:
        job = (
            await client.call_tool("cancel_experiment", {"experiment_id": "e1"})
        ).structured_content

    assert (job["status"], job["is_finished"]) == ("cancelled", True)
    assert job["progress"] == {"step": "runs", "done": 1, "total": 4}
    assert "rescore_experiment" in job["next_step"]


async def test_a_wait_for_a_cancelled_experiment_ends(fake_api, mcp_client):
    reports = iter([REPORT, REPORT | {"status": "cancelled"}])
    fake_api.answer("POST", "/experiments/e1/rescore", {"experiment_id": "e1", "status": "running"})
    fake_api.routes[("GET", "/experiments/e1/report")] = lambda _: httpx.Response(
        200, json=next(reports)
    )

    async with mcp_client as client:
        finished = (
            await client.call_tool("rescore_experiment", {"experiment_id": "e1"})
        ).structured_content

    assert finished["status"] == "cancelled"
