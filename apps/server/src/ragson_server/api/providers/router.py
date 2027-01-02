import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, Response, status

from ragson_server.api.batch_deletion import BatchDeletion
from ragson_server.api.providers.dependencies import (
    InputRedactingRoute,
    provider_errors_to_http,
)
from ragson_server.api.providers.schemas import LocalModelDownloadRequest, LocalModelInspectRequest
from ragson_server.api.schemas import (
    BatchDeleteResult,
    ConnectionBatchDeleteRequest,
    ConnectionCatalogResponse,
)
from ragson_server.application.chatgpt_plan.sessions import ChatGPTSessions
from ragson_server.application.providers.adapters.schemas import (
    LiveListingAccess,
    SubscriptionCatalogs,
)
from ragson_server.application.providers.call_settings import ModelCallSettingsService
from ragson_server.application.providers.catalog_views import provider_type_views
from ragson_server.application.providers.connection_testing import (
    run_and_store_connection_test,
    run_connection_test,
    run_draft_connection_test,
)
from ragson_server.application.providers.factory import ProviderFactory
from ragson_server.application.providers.generation_settings import GenerationSettingsService
from ragson_server.application.providers.local_model_operations import (
    delete_local_model,
    list_local_models,
    start_local_model_download,
)
from ragson_server.application.providers.model_listing import list_connection_models
from ragson_server.application.providers.openrouter_catalog import OpenRouterCatalogCache
from ragson_server.application.providers.registry import LocalModelDownloadRegistry
from ragson_server.application.providers.schemas import (
    ConnectionTestRequest,
    CreateProviderConnectionRequest,
    DefaultTemperatures,
    DraftConnectionTestRequest,
    ModelCallSettings,
    ModelCallSettingsUpdate,
    ProviderConnectionView,
    ProviderModelOption,
    ProviderTypeView,
    RoleDefaultsView,
    UpdateProviderConnectionRequest,
    UpdateRoleDefaultsRequest,
)
from ragson_server.application.providers.service import ProviderConnectionService
from ragson_server.application.providers.vercel_ai_gateway_catalog import (
    VercelAIGatewayCatalogCache,
)
from ragson_server.composition import (
    get_chatgpt_sessions,
    get_generation_settings_service,
    get_http_client,
    get_local_model_downloads,
    get_local_model_manager,
    get_model_call_settings_service,
    get_openrouter_catalog_cache,
    get_provider_connection_service,
    get_provider_factory,
    get_settings,
    get_subscription_catalogs,
    get_vercel_ai_gateway_catalog_cache,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.schemas import ProviderCapability
from ragson_server.infrastructure.connections.schemas import ConnectionStatus
from ragson_server.infrastructure.local_models.local_model_manager import LocalModelManager
from ragson_server.infrastructure.local_models.schemas import LocalModelInfo
from ragson_server.logging_config import get_logger

router = APIRouter(prefix="/providers", tags=["providers"], route_class=InputRedactingRoute)

logger = get_logger(__name__)


@router.get("/types", response_model=ConnectionCatalogResponse[ProviderTypeView])
def get_provider_catalog(
    connections: ProviderConnectionService = Depends(get_provider_connection_service),
) -> ConnectionCatalogResponse[ProviderTypeView]:
    return ConnectionCatalogResponse[ProviderTypeView](
        types=provider_type_views(),
        secrets_storage_available=connections.secrets_storage_available,
    )


@router.get("/connections", response_model=list[ProviderConnectionView])
async def list_provider_connections(
    connections: ProviderConnectionService = Depends(get_provider_connection_service),
) -> list[ProviderConnectionView]:
    with provider_errors_to_http():
        return list(await connections.list_connections())


@router.post("/connections/batch-delete", response_model=BatchDeleteResult)
async def batch_delete_provider_connections(
    request: ConnectionBatchDeleteRequest,
    connections: ProviderConnectionService = Depends(get_provider_connection_service),
) -> BatchDeleteResult:
    batch = BatchDeletion()
    for connection_id in request.connection_ids:
        with batch.deleting(connection_id), provider_errors_to_http():
            await connections.delete_connection(connection_id)
    result = batch.result()
    logger.info(
        "provider_connections_batch_deleted",
        deleted=result.deleted,
        failed=[failure.id for failure in result.failures],
    )
    return result


@router.get("/connections/{connection_id}", response_model=ProviderConnectionView)
async def get_provider_connection(
    connection_id: str,
    connections: ProviderConnectionService = Depends(get_provider_connection_service),
) -> ProviderConnectionView:
    with provider_errors_to_http():
        return await connections.connection_view(connection_id)


@router.post(
    "/connections",
    status_code=status.HTTP_201_CREATED,
    response_model=ProviderConnectionView,
)
async def create_provider_connection(
    request: CreateProviderConnectionRequest,
    background_tasks: BackgroundTasks,
    connections: ProviderConnectionService = Depends(get_provider_connection_service),
    factory: ProviderFactory = Depends(get_provider_factory),
) -> ProviderConnectionView:
    with provider_errors_to_http():
        created = await connections.create_connection(request.draft)
    background_tasks.add_task(
        run_and_store_connection_test,
        created.connection_id,
        connections=connections,
        factory=factory,
    )
    return created


@router.patch(
    "/connections/{connection_id}",
    response_model=ProviderConnectionView,
)
async def update_provider_connection(
    connection_id: str,
    request: UpdateProviderConnectionRequest,
    background_tasks: BackgroundTasks,
    connections: ProviderConnectionService = Depends(get_provider_connection_service),
    factory: ProviderFactory = Depends(get_provider_factory),
) -> ProviderConnectionView:
    with provider_errors_to_http():
        updated = await connections.update_connection(connection_id, request.patch)
    if request.patch.changes_credentials_or_capabilities:
        background_tasks.add_task(
            run_and_store_connection_test, connection_id, connections=connections, factory=factory
        )
    return updated


@router.delete(
    "/connections/{connection_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_provider_connection(
    connection_id: str,
    connections: ProviderConnectionService = Depends(get_provider_connection_service),
) -> Response:
    with provider_errors_to_http():
        await connections.delete_connection(connection_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/connections/draft-test", response_model=ConnectionStatus)
async def run_draft_provider_connection_test(
    request: DraftConnectionTestRequest,
    connections: ProviderConnectionService = Depends(get_provider_connection_service),
    factory: ProviderFactory = Depends(get_provider_factory),
) -> ConnectionStatus:
    with provider_errors_to_http():
        return await run_draft_connection_test(request, connections=connections, factory=factory)


@router.post(
    "/connections/{connection_id}/test",
    response_model=ConnectionStatus,
)
async def run_provider_connection_test(
    connection_id: str,
    request: ConnectionTestRequest,
    connections: ProviderConnectionService = Depends(get_provider_connection_service),
    factory: ProviderFactory = Depends(get_provider_factory),
) -> ConnectionStatus:
    with provider_errors_to_http():
        return await run_connection_test(
            connection_id, request.models, connections=connections, factory=factory
        )


@router.get("/connections/{connection_id}/models", response_model=list[ProviderModelOption])
async def list_provider_connection_models(
    connection_id: str,
    capability: ProviderCapability,
    *,
    live: bool = False,
    settings: Settings = Depends(get_settings),
    connections: ProviderConnectionService = Depends(get_provider_connection_service),
    local_models: LocalModelManager = Depends(get_local_model_manager),
    openrouter_catalog: OpenRouterCatalogCache = Depends(get_openrouter_catalog_cache),
    vercel_ai_gateway_catalog_cache: VercelAIGatewayCatalogCache = Depends(
        get_vercel_ai_gateway_catalog_cache
    ),
    subscription_catalogs: SubscriptionCatalogs = Depends(get_subscription_catalogs),
    http_client: httpx.AsyncClient = Depends(get_http_client),
    chatgpt_sessions: ChatGPTSessions = Depends(get_chatgpt_sessions),
) -> list[ProviderModelOption]:
    with provider_errors_to_http():
        return await list_connection_models(
            connection_id,
            capability,
            live=live,
            connections=connections,
            local_models=local_models,
            openrouter_catalog=openrouter_catalog.catalog(),
            vercel_ai_gateway_catalog_cache=vercel_ai_gateway_catalog_cache,
            subscription_catalogs=subscription_catalogs,
            access=LiveListingAccess(
                settings=settings,
                http_client=http_client,
                chatgpt_tokens=chatgpt_sessions.token_source,
            ),
        )


@router.get("/defaults", response_model=RoleDefaultsView)
async def get_role_defaults(
    connections: ProviderConnectionService = Depends(get_provider_connection_service),
) -> RoleDefaultsView:
    with provider_errors_to_http():
        return await connections.role_defaults_view()


@router.put("/defaults", response_model=RoleDefaultsView)
async def update_role_defaults(
    request: UpdateRoleDefaultsRequest,
    connections: ProviderConnectionService = Depends(get_provider_connection_service),
) -> RoleDefaultsView:
    with provider_errors_to_http():
        return await connections.update_role_defaults(request)


@router.get("/call-settings", response_model=ModelCallSettings)
async def get_model_call_settings(
    call_settings: ModelCallSettingsService = Depends(get_model_call_settings_service),
) -> ModelCallSettings:
    return await call_settings.settings_view()


@router.put("/call-settings", response_model=ModelCallSettings)
async def update_model_call_settings(
    request: ModelCallSettingsUpdate,
    call_settings: ModelCallSettingsService = Depends(get_model_call_settings_service),
) -> ModelCallSettings:
    return await call_settings.update(request)


@router.get("/default-temperatures", response_model=DefaultTemperatures)
async def get_default_temperatures(
    generation_settings: GenerationSettingsService = Depends(get_generation_settings_service),
) -> DefaultTemperatures:
    return await generation_settings.default_temperatures()


@router.put("/default-temperatures", response_model=DefaultTemperatures)
async def update_default_temperatures(
    request: DefaultTemperatures,
    generation_settings: GenerationSettingsService = Depends(get_generation_settings_service),
) -> DefaultTemperatures:
    return await generation_settings.update(request)


@router.get("/local-models", response_model=list[LocalModelInfo])
def get_local_models(
    capability: ProviderCapability | None = None,
    local_models: LocalModelManager = Depends(get_local_model_manager),
    downloads: LocalModelDownloadRegistry = Depends(get_local_model_downloads),
) -> list[LocalModelInfo]:
    return list_local_models(capability, manager=local_models, registry=downloads)


@router.post("/local-models/inspect", response_model=LocalModelInfo)
def inspect_local_model(
    request: LocalModelInspectRequest,
    local_models: LocalModelManager = Depends(get_local_model_manager),
    downloads: LocalModelDownloadRegistry = Depends(get_local_model_downloads),
) -> LocalModelInfo:
    with provider_errors_to_http():
        inspected = local_models.inspect(request.model_id, request.capability)
    return downloads.with_download_state(inspected)


@router.post(
    "/local-models/download",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=LocalModelInfo,
)
async def download_local_model(
    request: LocalModelDownloadRequest,
    local_models: LocalModelManager = Depends(get_local_model_manager),
    downloads: LocalModelDownloadRegistry = Depends(get_local_model_downloads),
) -> LocalModelInfo:
    with provider_errors_to_http():
        return start_local_model_download(
            request.model_id,
            request.capability,
            accept_remote_code=request.accept_remote_code,
            manager=local_models,
            registry=downloads,
        )


@router.delete("/local-models", status_code=status.HTTP_204_NO_CONTENT)
async def remove_local_model(
    model_id: str,
    connections: ProviderConnectionService = Depends(get_provider_connection_service),
    local_models: LocalModelManager = Depends(get_local_model_manager),
    downloads: LocalModelDownloadRegistry = Depends(get_local_model_downloads),
    factory: ProviderFactory = Depends(get_provider_factory),
) -> Response:
    with provider_errors_to_http():
        await delete_local_model(
            model_id,
            connections=connections,
            manager=local_models,
            registry=downloads,
            factory=factory,
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
