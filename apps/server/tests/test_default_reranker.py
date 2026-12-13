from datetime import UTC, datetime
from typing import override

from ragson_server.application.providers.default_reranker import ensure_default_reranker_downloaded
from ragson_server.application.providers.registry import LocalModelDownloadRegistry
from ragson_server.application.providers.schemas import LocalModelDownload
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability
from ragson_server.infrastructure.local_models.local_model_manager import LocalModelManager
from ragson_server.infrastructure.local_models.schemas import LocalModelState
from tests.test_provider_connections import make_provider_client

DEFAULT_RERANK_MODEL = "cross-encoder/ms-marco-MiniLM-L-6-v2"


class RecordingDownloadRegistry(LocalModelDownloadRegistry):
    def __init__(self, *, downloading: frozenset[str] = frozenset()) -> None:
        super().__init__()
        self._downloading = downloading
        self.started: list[tuple[str, ProviderCapability]] = []

    @override
    def is_downloading(self, model_id: str) -> bool:
        return model_id in self._downloading

    @override
    def start(
        self,
        model_id: str,
        capability: ProviderCapability,
        *,
        accept_remote_code: bool,
        manager: LocalModelManager,
        total_bytes: int | None,
    ) -> LocalModelDownload:
        self.started.append((model_id, capability))
        return LocalModelDownload(
            model_id=model_id,
            capability=capability,
            state=LocalModelState.DOWNLOADING,
            downloaded_bytes=0,
            total_bytes=total_bytes,
            started_at=datetime.now(UTC),
        )


async def test_boot_starts_the_download_of_the_default_local_reranker(tmp_path):
    _, connections = make_provider_client(tmp_path)
    registry = RecordingDownloadRegistry()

    await ensure_default_reranker_downloaded(
        connections=connections,
        manager=LocalModelManager(marker_directory=tmp_path / "markers"),
        registry=registry,
    )

    assert registry.started == [(DEFAULT_RERANK_MODEL, ProviderCapability.RERANK)]


async def test_boot_skips_a_default_reranker_that_is_already_downloading(tmp_path):
    _, connections = make_provider_client(tmp_path)
    registry = RecordingDownloadRegistry(downloading=frozenset({DEFAULT_RERANK_MODEL}))

    await ensure_default_reranker_downloaded(
        connections=connections,
        manager=LocalModelManager(marker_directory=tmp_path / "markers"),
        registry=registry,
    )

    assert registry.started == []
