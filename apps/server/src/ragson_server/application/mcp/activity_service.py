from collections.abc import AsyncIterator
from pathlib import PurePath

from pydantic import ValidationError

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.knowledge.okf_loader import bundle_title
from ragson_server.application.knowledge_base_drafts.storage import (
    read_upload_manifest,
    upload_paths,
)
from ragson_server.application.mcp.activity import AgentActivityLog, RecordNames
from ragson_server.application.mcp.schemas import (
    AgentActivity,
    AgentCall,
    JobWaitReport,
    RecordMention,
    RecordReference,
    ToolCallReport,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.app_database.base import AppDatabase
from ragson_server.infrastructure.app_database.errors import AppDatabaseError
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)


class AgentActivityService:
    """Names the records of each reported call, then keeps the call in the activity log."""

    def __init__(
        self,
        *,
        log: AgentActivityLog,
        names: RecordNames,
        app_database: AppDatabase,
        settings: Settings,
    ) -> None:
        self._log = log
        self._names = names
        self._app_database = app_database
        self._settings = settings

    async def record_call(self, report: ToolCallReport) -> None:
        call = AgentCall(
            call_id=report.call_id,
            tool=report.tool,
            state=report.state,
            started_at=report.started_at,
            ended_at=report.ended_at,
            records=await self._mentions(report.records),
            progress=None,
            error=report.error,
            waited_on_job=False,
        )
        self._log.record_call(
            call,
            client_name=report.client_name,
            client_version=report.client_version,
            task_id=report.task_id,
        )

    async def record_job(self, report: JobWaitReport) -> None:
        was_matched = self._log.record_job(report, records=await self._mentions(report.records))
        if not was_matched:
            logger.info("agent_activity_job_unmatched", task_id=report.task_id)

    def follow(self) -> AsyncIterator[AgentActivity]:
        return self._log.follow()

    async def _mentions(self, references: tuple[RecordReference, ...]) -> tuple[RecordMention, ...]:
        return tuple(
            [
                RecordMention(
                    kind=reference.kind,
                    record_id=reference.record_id,
                    name=await self._name_of(reference),
                )
                for reference in references
            ]
        )

    async def _name_of(self, reference: RecordReference) -> str | None:
        known_name = self._names.name_of(reference.kind, reference.record_id)
        if known_name is not None:
            return known_name
        read_name = await self._read_name(reference)
        if read_name is not None:
            self._names.keep(reference.kind, reference.record_id, read_name)
        return read_name

    async def _read_name(self, reference: RecordReference) -> str | None:
        """A record the agent named that does not exist, or no longer does, has no name."""
        record_id = reference.record_id
        try:
            match reference.kind:
                case "experiment":
                    stored = await self._app_database.experiments.get(record_id)
                    return stored.summary.name
                case "testset":
                    return (await self._app_database.testsets.get(record_id)).name
                case "evaluator":
                    saved = await self._app_database.evaluators.find(record_id)
                    return saved.name if saved is not None else None
                case "knowledge_base":
                    return await run_blocking(
                        BlockingPool.FILES_AND_CPU,
                        _knowledge_base_title,
                        record_id,
                        self._settings,
                    )
                case "index" | "testset_generation":
                    return None
        except AppDatabaseError:
            return None


def _knowledge_base_title(knowledge_base_id: str, settings: Settings) -> str | None:
    """The title the knowledge base screen shows: its upload manifest, else its bundle."""
    if not _is_plain_directory_name(knowledge_base_id):
        return None
    try:
        manifest = read_upload_manifest(upload_paths(knowledge_base_id, settings))
        if manifest is not None:
            return manifest.title
        return bundle_title(settings.knowledge_bases_directory / knowledge_base_id)
    except (OSError, ValidationError):
        return None


def _is_plain_directory_name(record_id: str) -> bool:
    return PurePath(record_id).name == record_id and not record_id.startswith(".")
