import asyncio
from datetime import UTC, datetime, timedelta

import pytest
from pydantic import ValidationError

from ragson_server.application.mcp.activity import (
    KEPT_AFTER_END,
    NAME_KEPT_FOR,
    AgentActivityLog,
    RecordNames,
)
from ragson_server.application.mcp.activity_service import AgentActivityService
from ragson_server.application.mcp.schemas import (
    AgentActivity,
    AgentCall,
    AgentCallState,
    JobProgress,
    JobWaitReport,
    RecordMention,
    RecordReference,
    ToolCallReport,
)
from ragson_server.config import Settings
from tests.conftest import connected_app_database, write_demo_bundle
from tests.test_evaluator_store import POLICY_NUMBER

FOLLOW_TIMEOUT_SECONDS = 5
STARTED_AT = datetime(2026, 12, 17, 10, 0, tzinfo=UTC)


class Clock:
    def __init__(self) -> None:
        self.now = STARTED_AT

    def __call__(self) -> datetime:
        return self.now


def call(
    call_id: str,
    *,
    state: AgentCallState = "running",
    tool: str = "build_index",
    started_at: datetime = STARTED_AT,
) -> AgentCall:
    is_ended = state in ("done", "failed")
    return AgentCall(
        call_id=call_id,
        tool=tool,
        state=state,
        started_at=started_at,
        ended_at=started_at if is_ended else None,
        records=(),
        progress=None,
        error=None,
        waited_on_job=False,
        checked_running_job=False,
    )


def record(
    log: AgentActivityLog,
    agent_call: AgentCall,
    *,
    client_name: str = "claude-code",
    task_id: str | None = None,
) -> None:
    log.record_call(agent_call, client_name=client_name, client_version="2.1.4", task_id=task_id)


def job_report(*, is_finished: bool, error: str | None = None) -> JobWaitReport:
    return JobWaitReport(
        task_id="task-1",
        records=(RecordReference(kind="experiment", record_id="experiment-1"),),
        progress=JobProgress(done=3, total=10, step="answering"),
        is_finished=is_finished,
        error=error,
    )


EXPERIMENT = (RecordMention(kind="experiment", record_id="experiment-1", name="Rerank"),)


def states_of(activity: AgentActivity) -> list[AgentCallState]:
    return [agent_call.state for agent in activity.agents for agent_call in agent.calls]


def test_a_call_reported_twice_shows_once_with_its_later_state():
    log = AgentActivityLog()
    record(log, call("call-1"))
    record(log, call("call-1", state="done"))

    assert states_of(log.snapshot()) == ["done"]


def test_a_late_running_report_never_moves_an_ended_call_back():
    log = AgentActivityLog()
    record(log, call("call-1", state="done"))
    record(log, call("call-1"))

    assert states_of(log.snapshot()) == ["done"]


def test_agents_show_the_latest_call_first_and_their_calls_oldest_first():
    log = AgentActivityLog()
    later = STARTED_AT + timedelta(minutes=1)
    record(log, call("codex-call", started_at=STARTED_AT), client_name="codex")
    record(log, call("claude-later", started_at=later))
    record(log, call("claude-first", started_at=STARTED_AT))

    agents = log.snapshot().agents

    assert [agent.client_name for agent in agents] == ["claude-code", "codex"]
    assert [agent_call.call_id for agent_call in agents[0].calls] == [
        "claude-first",
        "claude-later",
    ]


def test_an_ended_call_leaves_after_ten_minutes():
    clock = Clock()
    log = AgentActivityLog(clock=clock)
    record(log, call("call-1", state="done"))

    clock.now = STARTED_AT + KEPT_AFTER_END + timedelta(seconds=1)

    assert log.snapshot().agents == ()


def test_a_job_report_moves_its_waiting_call_and_names_the_job():
    log = AgentActivityLog()
    record(log, call("call-1", state="waiting", tool="create_experiment"), task_id="task-1")

    assert log.record_job(job_report(is_finished=False), records=EXPERIMENT)
    waiting = log.snapshot().agents[0].calls[0]
    assert waiting.state == "waiting"
    assert waiting.progress == JobProgress(done=3, total=10, step="answering")
    assert waiting.records == EXPERIMENT

    assert log.record_job(job_report(is_finished=True, error="The judge failed"), records=())
    failed = log.snapshot().agents[0].calls[0]
    assert failed.state == "failed"
    assert failed.ended_at is not None
    assert failed.error == "The judge failed"
    assert failed.waited_on_job


def test_a_job_report_of_no_waiting_call_changes_nothing():
    log = AgentActivityLog()
    record(log, call("call-1"), task_id="task-1")

    assert not log.record_job(job_report(is_finished=True), records=EXPERIMENT)
    assert states_of(log.snapshot()) == ["running"]


def test_a_job_report_that_lands_before_its_waiting_call_still_ends_it():
    log = AgentActivityLog()

    assert not log.record_job(job_report(is_finished=True), records=EXPERIMENT)
    record(log, call("call-1", state="waiting"), task_id="task-1")

    assert states_of(log.snapshot()) == ["done"]


def test_a_report_with_a_time_of_no_zone_is_refused():
    with pytest.raises(ValidationError):
        ToolCallReport.model_validate(
            call_report().model_dump() | {"started_at": datetime(2026, 12, 17, 10)}
        )


async def second_snapshot(log: AgentActivityLog) -> AgentActivity:
    async with asyncio.timeout(FOLLOW_TIMEOUT_SECONDS):
        snapshots = log.follow()
        await anext(snapshots)
        return await anext(snapshots)


async def test_every_follower_gets_the_snapshot_of_a_new_call():
    log = AgentActivityLog()
    followers = [asyncio.create_task(second_snapshot(log)) for _ in range(2)]
    await asyncio.sleep(0)
    record(log, call("call-1"))

    for snapshot in await asyncio.gather(*followers):
        assert states_of(snapshot) == ["running"]


def test_a_kept_name_expires_so_a_rename_shows():
    clock = Clock()
    names = RecordNames(clock=clock)
    names.keep("experiment", "experiment-1", "Rerank")

    assert names.name_of("experiment", "experiment-1") == "Rerank"
    clock.now = STARTED_AT + NAME_KEPT_FOR + timedelta(seconds=1)
    assert names.name_of("experiment", "experiment-1") is None


def call_report(*references: RecordReference) -> ToolCallReport:
    return ToolCallReport(
        call_id="call-1",
        client_name="claude-code",
        client_version=None,
        tool="get_experiment",
        state="running",
        started_at=STARTED_AT,
        ended_at=None,
        task_id=None,
        records=references,
        error=None,
        checked_running_job=False,
    )


async def test_the_service_names_known_records_and_leaves_the_others_unnamed(tmp_path):
    knowledge_bases_directory = tmp_path / "knowledge_bases"
    write_demo_bundle(knowledge_bases_directory / "support_docs")
    (knowledge_bases_directory / "support_docs" / "index.md").write_text(
        "---\ntitle: Support docs\n---\n", encoding="utf-8"
    )
    app_database = connected_app_database(tmp_path / "app.sqlite3")
    await app_database.evaluators.save(POLICY_NUMBER)
    log = AgentActivityLog()
    service = AgentActivityService(
        log=log,
        names=RecordNames(),
        app_database=app_database,
        settings=Settings(knowledge_bases_directory=knowledge_bases_directory),
    )

    await service.record_call(
        call_report(
            RecordReference(kind="knowledge_base", record_id="support_docs"),
            RecordReference(kind="evaluator", record_id=POLICY_NUMBER.evaluator_id),
            RecordReference(kind="experiment", record_id="never-saved"),
            RecordReference(kind="testset", record_id="never-saved"),
            RecordReference(kind="knowledge_base", record_id="../support_docs"),
        )
    )

    names = [mention.name for mention in log.snapshot().agents[0].calls[0].records]
    assert names == ["Support docs", POLICY_NUMBER.name, None, None, None]
