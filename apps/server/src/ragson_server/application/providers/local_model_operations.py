from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_server.application.providers.errors import LocalModelDownloadInProgressError
from ragson_server.application.providers.factory import ProviderFactory
from ragson_server.application.providers.registry import LocalModelDownloadRegistry
from ragson_server.application.providers.service import (
    LOCAL_CONNECTION_ID,
    ProviderConnectionService,
)
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability
from ragson_server.infrastructure.local_models.local_model_manager import LocalModelManager
from ragson_server.infrastructure.local_models.schemas import LocalModelInfo


def list_local_models(
    capability: ProviderCapability | None,
    *,
    manager: LocalModelManager,
    registry: LocalModelDownloadRegistry,
) -> list[LocalModelInfo]:
    listed_models = manager.list_models(capability)
    listed_model_ids = {listed_model.model_id for listed_model in listed_models}
    unlisted_downloads = [
        manager.model_info(download.model_id, download.capability)
        for download in registry.downloads()
        if download.model_id not in listed_model_ids
        and (capability is None or download.capability is capability)
    ]
    return [
        registry.with_download_state(model_info)
        for model_info in [*listed_models, *unlisted_downloads]
    ]


def start_local_model_download(
    model_id: str,
    capability: ProviderCapability,
    *,
    accept_remote_code: bool,
    manager: LocalModelManager,
    registry: LocalModelDownloadRegistry,
) -> LocalModelInfo:
    manager.ensure_downloadable(model_id, accept_remote_code=accept_remote_code)
    model_info = manager.model_info(model_id, capability)
    registry.start(
        model_id,
        model_info.capability,
        accept_remote_code=accept_remote_code,
        manager=manager,
        total_bytes=model_info.size_bytes,
    )
    return registry.with_download_state(model_info)


async def delete_local_model(
    model_id: str,
    *,
    connections: ProviderConnectionService,
    manager: LocalModelManager,
    registry: LocalModelDownloadRegistry,
    factory: ProviderFactory,
) -> None:
    if registry.is_downloading(model_id):
        raise LocalModelDownloadInProgressError(model_id=model_id)
    await connections.ensure_local_model_unreferenced(model_id)
    await run_blocking(BlockingPool.FILES_AND_CPU, manager.delete, model_id)
    registry.forget(model_id)
    await factory.evict_connection(LOCAL_CONNECTION_ID)
