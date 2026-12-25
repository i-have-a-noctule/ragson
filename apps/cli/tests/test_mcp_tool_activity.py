import json
from datetime import UTC, datetime

import httpx

from ragson_cli.api_client import RagsonApi
from ragson_cli.mcp.activity_reporter import ActivityReporter
from ragson_cli.mcp.schemas.tool_activity import RecordReference, ToolCallReport
from ragson_cli.mcp.tool_records import is_running_job, records_of
from tests.conftest import FakeRagsonApi

CALLS_PATH = "/mcp/activity/calls"
JOBS_PATH = "/mcp/activity/jobs"


def call_reports(fake_api: FakeRagsonApi) -> list[dict[str, object]]:
    return [
        json.loads(request.content)
        for request in fake_api.activity_reports
        if request.url.path.endswith(CALLS_PATH)
    ]


def test_a_new_experiment_names_its_knowledge_base_its_testset_then_itself():
    arguments = {
        "experiment": {"name": "Rerank", "knowledge_base_id": "docs", "testset_id": "t1"},
        "evaluator_ids": ["evl_1"],
    }
    started = {"kind": "experiment", "job_id": "e1", "knowledge_base_id": "docs"}

    assert records_of(arguments, started) == (
        RecordReference(kind="evaluator", record_id="evl_1"),
        RecordReference(kind="knowledge_base", record_id="docs"),
        RecordReference(kind="testset", record_id="t1"),
        RecordReference(kind="experiment", record_id="e1"),
    )


def test_a_delete_names_the_records_it_deletes():
    assert records_of({"kind": "testsets", "ids": ["t1", "t2"]}, None) == (
        RecordReference(kind="testset", record_id="t1"),
        RecordReference(kind="testset", record_id="t2"),
    )


def test_an_index_delete_names_its_indexes_apart_from_their_knowledge_base():
    arguments = {
        "kind": "indexes",
        "ids": ["small#semantic@env:chroma"],
        "knowledge_base_id": "docs",
    }

    assert records_of(arguments, None) == (
        RecordReference(kind="knowledge_base", record_id="docs"),
        RecordReference(kind="index", record_id="small#semantic@env:chroma"),
    )


async def test_a_tool_call_is_reported_when_it_starts_and_when_it_ends(fake_api, legacy_client):
    fake_api.answer("POST", "/experiments/batch-delete", {"deleted": ["e1"], "failures": []})

    async with legacy_client as client:
        await client.call_tool("delete", {"kind": "experiments", "ids": ["e1"]})

    running, done = call_reports(fake_api)
    assert running["call_id"] == done["call_id"]
    assert (running["tool"], running["state"], running["ended_at"]) == ("delete", "running", None)
    assert done["state"] == "done"
    assert done["ended_at"] is not None
    assert done["records"] == [{"kind": "experiment", "record_id": "e1"}]
    assert "ids" not in json.dumps(done)


async def test_a_failed_tool_is_reported_and_still_answers_the_agent(fake_api, mcp_client):
    async with mcp_client as client:
        outcome = await client.call_tool(
            "delete",
            {"kind": "indexes", "ids": ["small#recursive-1000-200@env:chroma"]},
            raise_on_error=False,
        )

    assert outcome.is_error
    assert "pass knowledge_base_id" in outcome.content[0].text
    failed = call_reports(fake_api)[-1]
    assert failed["state"] == "failed"
    assert "pass knowledge_base_id" in str(failed["error"])


def refuse(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectError("refused", request=request)


async def test_a_stopped_server_fails_no_report(agent_settings):
    async with RagsonApi.from_settings(
        agent_settings, transport=httpx.MockTransport(refuse)
    ) as api:
        reporter = ActivityReporter(api=api)
        reporter.send_call(
            ToolCallReport(
                call_id="c1",
                client_name="claude-code",
                client_version=None,
                tool="get_status",
                state="running",
                started_at=datetime(2026, 12, 17, 10, tzinfo=UTC),
                ended_at=None,
                task_id=None,
                records=(),
                error=None,
                checked_running_job=False,
            )
        )
        await reporter.finish()


def job_reports(fake_api: FakeRagsonApi) -> list[dict[str, object]]:
    return [
        json.loads(request.content)
        for request in fake_api.activity_reports
        if request.url.path.endswith(JOBS_PATH)
    ]


async def test_a_task_call_waits_and_its_worker_reports_the_job_until_it_ends(fake_api, mcp_client):
    fake_api.answer(
        "POST",
        "/knowledge-bases/docs/indexes",
        {
            "knowledge_base_id": "docs",
            "index_id": "recursive-1000-200",
            "status": "building",
            "vector_store_connection_id": "env:chroma",
        },
    )
    fake_api.answer(
        "GET",
        "/knowledge-bases/docs/indexes",
        [
            {
                "index_id": "recursive-1000-200",
                "is_default": True,
                "status": "ready",
                "embedding_model": "small",
                "vector_store_connection_id": "env:chroma",
            }
        ],
    )
    chunking = {"chunker": "recursive", "chunk_size": 1000, "chunk_overlap": 200}

    async with mcp_client as client:
        await client.call_tool("build_index", {"knowledge_base_id": "docs", "chunking": chunking})

    waiting = call_reports(fake_api)[-1]
    assert waiting["state"] == "waiting"
    assert waiting["task_id"] is not None
    reports = job_reports(fake_api)
    assert {report["task_id"] for report in reports} == {waiting["task_id"]}
    assert reports[-1]["is_finished"] is True
    assert reports[-1]["records"] == [{"kind": "knowledge_base", "record_id": "docs"}]


async def test_a_task_that_fails_in_its_worker_ends_its_job_with_the_error(fake_api, mcp_client):
    fake_api.answer(
        "POST",
        "/knowledge-bases/docs/indexes",
        {"detail": "the knowledge base is being published"},
        status_code=409,
    )
    chunking = {"chunker": "recursive", "chunk_size": 1000, "chunk_overlap": 200}

    async with mcp_client as client:
        task = await client.call_tool(
            "build_index",
            {"knowledge_base_id": "docs", "chunking": chunking},
            raise_on_error=False,
        )

    assert task.is_error
    waiting = call_reports(fake_api)[-1]
    ended = job_reports(fake_api)[-1]
    assert (waiting["state"], ended["task_id"]) == ("waiting", waiting["task_id"])
    assert ended["is_finished"] is True
    assert "being published" in str(ended["error"])


def test_only_a_job_still_at_work_is_a_running_job():
    assert is_running_job({"kind": "experiment", "job_id": "e1", "is_finished": False})
    assert not is_running_job({"kind": "experiment", "job_id": "e1", "is_finished": True})
    assert not is_running_job({"experiment_id": "e1", "cases": []})
    assert not is_running_job(None)
