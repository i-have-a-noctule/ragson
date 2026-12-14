from ragson_server.application.providers.local_model_operations import start_local_model_download
from ragson_server.application.providers.registry import LocalModelDownloadRegistry
from ragson_server.application.providers.role_schemas import ProviderRole
from ragson_server.application.providers.service import (
    LOCAL_CONNECTION_ID,
    ProviderConnectionService,
)
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability
from ragson_server.infrastructure.local_models.local_model_manager import LocalModelManager
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)


async def ensure_default_reranker_downloaded(
    *,
    connections: ProviderConnectionService,
    manager: LocalModelManager,
    registry: LocalModelDownloadRegistry,
) -> None:
    selection = (await connections.default_selection(ProviderRole.RERANK)).selection
    if selection is None or selection.connection_id != LOCAL_CONNECTION_ID:
        return
    is_on_disk_or_arriving = manager.is_downloaded(selection.model) or registry.is_downloading(
        selection.model
    )
    if is_on_disk_or_arriving:
        return
    start_local_model_download(
        selection.model,
        ProviderCapability.RERANK,
        accept_remote_code=False,
        manager=manager,
        registry=registry,
    )
    logger.info("default_reranker_download_started", model_id=selection.model)
