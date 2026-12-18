import asyncio
from collections.abc import AsyncIterator, Callable, Iterable
from datetime import UTC, datetime, timedelta
from itertools import groupby
from typing import Final

from ragson_server.application.mcp.schemas import (
    ActivityRecordKind,
    AgentActivity,
    AgentCall,
    AgentCallState,
    AgentWork,
    EarlyJobReport,
    JobWaitReport,
    RecordMention,
    StoredCall,
)

KEPT_AFTER_END: Final = timedelta(minutes=10)
# A call whose MCP server stopped reporting it is gone; a waiting task reports at each poll.
OPEN_CALL_LIMIT: Final = timedelta(minutes=30)
NAME_KEPT_FOR: Final = timedelta(minutes=10)
# The task worker can report its job before the report of its waiting call has landed.
EARLY_JOB_KEPT_FOR: Final = timedelta(minutes=1)
MAXIMUM_CALLS_PER_AGENT: Final = 50
# Reports travel in the background, so a late one never moves a call back to an earlier state.
STATE_ORDER: Final[dict[AgentCallState, int]] = {
    "running": 0,
    "waiting": 1,
    "done": 2,
    "failed": 2,
}


def _utc_now() -> datetime:
    return datetime.now(UTC)


class AgentActivityLog:
    """The tool calls of the agents in the last minutes, and the followers of their snapshot."""

    def __init__(self, *, clock: Callable[[], datetime] = _utc_now) -> None:
        self._clock = clock
        self._calls: dict[str, StoredCall] = {}
        self._early_jobs: dict[str, EarlyJobReport] = {}
        self._changed = asyncio.Event()

    def record_call(
        self,
        call: AgentCall,
        *,
        client_name: str,
        client_version: str | None,
        task_id: str | None,
    ) -> None:
        kept = self._calls.get(call.call_id)
        is_late_report = kept is not None and _goes_back(kept.call.state, call.state)
        if is_late_report:
            return
        stored = StoredCall(
            call=call,
            client_name=client_name,
            client_version=client_version,
            task_id=task_id,
            updated_at=self._clock(),
        )
        self._calls[call.call_id] = stored
        waits_on_task = call.state == "waiting" and task_id is not None
        early_job = (
            self._early_jobs.pop(task_id) if waits_on_task and task_id in self._early_jobs else None
        )
        if early_job is not None:
            self._apply_job(stored, early_job.report, early_job.records)
        self._changed_now()

    def record_job(self, report: JobWaitReport, *, records: tuple[RecordMention, ...]) -> bool:
        """Moves the waiting call of the report's task. False when no call waits on that task
        yet: the report then waits a minute for its call."""
        waiting = next(
            (
                stored
                for stored in self._calls.values()
                if stored.task_id == report.task_id and stored.call.state == "waiting"
            ),
            None,
        )
        if waiting is None:
            self._keep_early(report, records)
            return False
        self._apply_job(waiting, report, records)
        self._changed_now()
        return True

    def _apply_job(
        self, waiting: StoredCall, report: JobWaitReport, records: tuple[RecordMention, ...]
    ) -> None:
        self._calls[waiting.call.call_id] = waiting.model_copy(
            update={
                "call": _call_after_job(waiting.call, report, records, now=self._clock()),
                "updated_at": self._clock(),
            }
        )

    def _keep_early(self, report: JobWaitReport, records: tuple[RecordMention, ...]) -> None:
        kept = self._early_jobs.get(report.task_id)
        if kept is not None and kept.report.is_finished and not report.is_finished:
            return
        self._early_jobs[report.task_id] = EarlyJobReport(
            report=report, records=records, received_at=self._clock()
        )

    def snapshot(self) -> AgentActivity:
        self._prune()
        by_agent = sorted(self._calls.values(), key=_client_name_of)
        agents = [_agent_work(list(calls)) for _, calls in groupby(by_agent, _client_name_of)]
        agents.sort(key=lambda agent: agent.calls[-1].started_at, reverse=True)
        return AgentActivity(agents=tuple(agents), sent_at=self._clock())

    async def follow(self) -> AsyncIterator[AgentActivity]:
        """Yields the snapshot now, then after each change, until the follower leaves."""
        while True:
            # Taken before the snapshot, so a change while a follower yields still wakes it.
            changed = self._changed
            yield self.snapshot()
            await changed.wait()

    def _prune(self) -> None:
        now = self._clock()
        self._calls = {
            call_id: stored
            for call_id, stored in self._calls.items()
            if now - stored.updated_at <= _kept_for(stored.call)
        }
        self._early_jobs = {
            task_id: early
            for task_id, early in self._early_jobs.items()
            if now - early.received_at <= EARLY_JOB_KEPT_FOR
        }

    def _changed_now(self) -> None:
        self._prune()
        self._changed.set()
        self._changed = asyncio.Event()


class RecordNames:
    """The names of the records that calls mention, kept a short while so a rename shows."""

    def __init__(self, *, clock: Callable[[], datetime] = _utc_now) -> None:
        self._clock = clock
        self._names: dict[tuple[ActivityRecordKind, str], tuple[str, datetime]] = {}

    def name_of(self, kind: ActivityRecordKind, record_id: str) -> str | None:
        kept = self._names.get((kind, record_id))
        if kept is None:
            return None
        name, kept_at = kept
        return name if self._clock() - kept_at <= NAME_KEPT_FOR else None

    def keep(self, kind: ActivityRecordKind, record_id: str, name: str) -> None:
        self._names[(kind, record_id)] = (name, self._clock())


def _client_name_of(stored: StoredCall) -> str:
    return stored.client_name


def _goes_back(kept: AgentCallState, reported: AgentCallState) -> bool:
    return STATE_ORDER[reported] < STATE_ORDER[kept]


def _kept_for(call: AgentCall) -> timedelta:
    return KEPT_AFTER_END if call.ended_at is not None else OPEN_CALL_LIMIT


def _call_after_job(
    call: AgentCall, report: JobWaitReport, records: tuple[RecordMention, ...], *, now: datetime
) -> AgentCall:
    if not report.is_finished:
        return call.model_copy(
            update={
                "progress": report.progress,
                "records": _merged(call.records, records),
                "waited_on_job": True,
            }
        )
    finished_state: AgentCallState = "failed" if report.error is not None else "done"
    return call.model_copy(
        update={
            "state": finished_state,
            "ended_at": now,
            "progress": report.progress,
            "records": _merged(call.records, records),
            "error": report.error,
            "waited_on_job": True,
        }
    )


def _merged(
    kept: tuple[RecordMention, ...], reported: Iterable[RecordMention]
) -> tuple[RecordMention, ...]:
    known = {(mention.kind, mention.record_id) for mention in kept}
    added = tuple(mention for mention in reported if (mention.kind, mention.record_id) not in known)
    return kept + added


def _agent_work(calls: list[StoredCall]) -> AgentWork:
    calls.sort(key=lambda stored: stored.call.started_at)
    newest = calls[-1]
    return AgentWork(
        client_name=newest.client_name,
        client_version=newest.client_version,
        calls=tuple(stored.call for stored in calls[-MAXIMUM_CALLS_PER_AGENT:]),
    )
