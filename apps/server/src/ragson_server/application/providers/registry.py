import asyncio
from datetime import UTC, datetime
from functools import partial

from ragson_server.application.providers.schemas import LocalModelDownload
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability
from ragson_server.infrastructure.connections.errors import ConnectionManagementError
from ragson_server.infrastructure.local_models.errors import LocalModelError
from ragson_server.infrastructure.local_models.local_model_manager import LocalModelManager
from ragson_server.infrastructure.local_models.schemas import LocalModelInfo, LocalModelState
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

ACTIVE_OR_FAILED_STATES = frozenset({LocalModelState.DOWNLOADING, LocalModelState.FAILED})
DOWNLOAD_FAILURES = (LocalModelError, ConnectionManagementError)


def _record_progress(download: LocalModelDownload, downloaded_bytes: int) -> None:
    download.downloaded_bytes = downloaded_bytes


async def _run_download(
    download: LocalModelDownload, manager: LocalModelManager, *, accept_remote_code: bool
) -> None:
    try:
        await asyncio.to_thread(
            manager.download,
            download.model_id,
            download.capability,
            accept_remote_code=accept_remote_code,
            progress=partial(_record_progress, download),
        )
    except DOWNLOAD_FAILURES as error:
        download.state = LocalModelState.FAILED
        download.error = str(error)
        logger.exception("local_model_download_failed", model_id=download.model_id)
    else:
        download.state = LocalModelState.READY
    finally:
        download.finished_at = datetime.now(UTC)


class LocalModelDownloadRegistry:
    def __init__(self) -> None:
        self._downloads: dict[str, LocalModelDownload] = {}
        self._running_tasks: set[asyncio.Task[None]] = set()

    def get(self, model_id: str) -> LocalModelDownload | None:
        return self._downloads.get(model_id)

    def is_downloading(self, model_id: str) -> bool:
        download = self.get(model_id)
        return download is not None and download.state is LocalModelState.DOWNLOADING

    def start(
        self,
        model_id: str,
        capability: ProviderCapability,
        *,
        accept_remote_code: bool,
        manager: LocalModelManager,
        total_bytes: int | None,
    ) -> LocalModelDownload:
        if self.is_downloading(model_id):
            return self._downloads[model_id]
        download = LocalModelDownload(
            model_id=model_id,
            capability=capability,
            state=LocalModelState.DOWNLOADING,
            downloaded_bytes=0,
            total_bytes=total_bytes,
            started_at=datetime.now(UTC),
        )
        self._downloads[model_id] = download
        task = asyncio.get_running_loop().create_task(
            _run_download(download, manager, accept_remote_code=accept_remote_code)
        )
        self._running_tasks.add(task)
        task.add_done_callback(self._running_tasks.discard)
        return download

    def downloads(self) -> list[LocalModelDownload]:
        return list(self._downloads.values())

    def forget(self, model_id: str) -> None:
        self._downloads.pop(model_id, None)

    def with_download_state(self, model_info: LocalModelInfo) -> LocalModelInfo:
        download = self.get(model_info.model_id)
        if download is None or download.state not in ACTIVE_OR_FAILED_STATES:
            return model_info
        return model_info.model_copy(
            update={
                "state": download.state,
                "downloaded_bytes": download.downloaded_bytes,
                "error": download.error,
            }
        )
