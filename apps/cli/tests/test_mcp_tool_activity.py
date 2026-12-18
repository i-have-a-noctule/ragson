import json
from datetime import UTC, datetime

import httpx

from ragson_cli.api_client import RagsonApi
from ragson_cli.mcp.activity_reporter import ActivityReporter
from ragson_cli.mcp.schemas.tool_activity import RecordReference, ToolCallReport
from ragson_cli.mcp.tool_records import records_of
from tests.conftest import FakeRagsonApi

CALLS_PATH = "/mcp/activity/calls"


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
            )
        )
        await reporter.finish()
