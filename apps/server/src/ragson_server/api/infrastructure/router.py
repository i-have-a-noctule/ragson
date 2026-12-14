from fastapi import APIRouter, BackgroundTasks, Depends, Response, status

from ragson_server.api.batch_deletion import BatchDeletion
from ragson_server.api.infrastructure.dependencies import infrastructure_errors_to_http
from ragson_server.api.providers.dependencies import (
    InputRedactingRoute,
)
from ragson_server.api.schemas import (
    BatchDeleteResult,
    ConnectionBatchDeleteRequest,
    ConnectionCatalogResponse,
)
from ragson_server.application.infrastructure.catalog_views import infrastructure_type_views
from ragson_server.application.infrastructure.connection_testing import (
    run_and_store_infrastructure_connection_test,
    run_infrastructure_connection_test,
)
from ragson_server.application.infrastructure.factory import InfrastructureFactory
from ragson_server.application.infrastructure.registry import DatabaseCopyTracker
from ragson_server.application.infrastructure.resolution import InfrastructureResolver
from ragson_server.application.infrastructure.schemas import (
    CreateInfrastructureConnectionRequest,
    DatabaseCopyStatus,
    InfrastructureChange,
    InfrastructureConnectionView,
    InfrastructureDefaultsView,
    InfrastructureTypeView,
    UpdateInfrastructureConnectionRequest,
    UpdateInfrastructureDefaultsRequest,
)
from ragson_server.application.infrastructure.service import InfrastructureConnectionService
from ragson_server.application.infrastructure.switching import (
    KnowledgeBaseReindex,
    apply_infrastructure_defaults,
    schedule_reindex_if_activated,
)
from ragson_server.application.providers.call_settings import ModelCallSettingsService
from ragson_server.composition import (
    get_database_copy_tracker,
    get_infrastructure_connection_service,
    get_infrastructure_factory,
    get_infrastructure_resolver,
    get_knowledge_base_reindex,
    get_model_call_settings_service,
    get_settings,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.connections.schemas import ConnectionStatus
from ragson_server.logging_config import get_logger

router = APIRouter(
    prefix="/infrastructure", tags=["infrastructure"], route_class=InputRedactingRoute
)

logger = get_logger(__name__)


@router.get("/types", response_model=ConnectionCatalogResponse[InfrastructureTypeView])
def get_infrastructure_catalog(
    connections: InfrastructureConnectionService = Depends(get_infrastructure_connection_service),
) -> ConnectionCatalogResponse[InfrastructureTypeView]:
    return ConnectionCatalogResponse[InfrastructureTypeView](
        types=infrastructure_type_views(),
        secrets_storage_available=connections.secrets_storage_available,
    )


@router.get("/connections", response_model=list[InfrastructureConnectionView])
async def list_infrastructure_connections(
    connections: InfrastructureConnectionService = Depends(get_infrastructure_connection_service),
) -> list[InfrastructureConnectionView]:
    with infrastructure_errors_to_http():
        return list(await connections.list_connections())


@router.post("/connections/batch-delete", response_model=BatchDeleteResult)
async def batch_delete_infrastructure_connections(
    request: ConnectionBatchDeleteRequest,
    connections: InfrastructureConnectionService = Depends(get_infrastructure_connection_service),
) -> BatchDeleteResult:
    batch = BatchDeletion()
    for connection_id in request.connection_ids:
        with batch.deleting(connection_id), infrastructure_errors_to_http():
            await connections.delete_connection(connection_id)
    result = batch.result()
    logger.info(
        "infrastructure_connections_batch_deleted",
        deleted=result.deleted,
        failed=[failure.id for failure in result.failures],
    )
    return result


@router.get("/connections/{connection_id}", response_model=InfrastructureConnectionView)
async def get_infrastructure_connection(
    connection_id: str,
    connections: InfrastructureConnectionService = Depends(get_infrastructure_connection_service),
) -> InfrastructureConnectionView:
    with infrastructure_errors_to_http():
        return await connections.connection_view(connection_id)


@router.post(
    "/connections",
    status_code=status.HTTP_201_CREATED,
    response_model=InfrastructureConnectionView,
)
async def create_infrastructure_connection(
    request: CreateInfrastructureConnectionRequest,
    background_tasks: BackgroundTasks,
    connections: InfrastructureConnectionService = Depends(get_infrastructure_connection_service),
    factory: InfrastructureFactory = Depends(get_infrastructure_factory),
    reindex: KnowledgeBaseReindex = Depends(get_knowledge_base_reindex),
) -> InfrastructureConnectionView:
    with infrastructure_errors_to_http():
        created_connection = await connections.create_connection(request.draft)
    background_tasks.add_task(
        run_and_store_infrastructure_connection_test,
        created_connection.connection_id,
        connections=connections,
        factory=factory,
    )
    schedule_reindex_if_activated(
        created_connection, reindex=reindex, schedule=background_tasks.add_task
    )
    return created_connection


@router.patch(
    "/connections/{connection_id}",
    response_model=InfrastructureConnectionView,
)
async def update_infrastructure_connection(
    connection_id: str,
    request: UpdateInfrastructureConnectionRequest,
    background_tasks: BackgroundTasks,
    connections: InfrastructureConnectionService = Depends(get_infrastructure_connection_service),
    factory: InfrastructureFactory = Depends(get_infrastructure_factory),
) -> InfrastructureConnectionView:
    with infrastructure_errors_to_http():
        updated_connection = await connections.update_connection(connection_id, request.patch)
    if request.patch.changes_credentials_or_capabilities:
        background_tasks.add_task(
            run_and_store_infrastructure_connection_test,
            connection_id,
            connections=connections,
            factory=factory,
        )
    return updated_connection


@router.delete(
    "/connections/{connection_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_infrastructure_connection(
    connection_id: str,
    connections: InfrastructureConnectionService = Depends(get_infrastructure_connection_service),
) -> Response:
    with infrastructure_errors_to_http():
        await connections.delete_connection(connection_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/connections/{connection_id}/test",
    response_model=ConnectionStatus,
)
async def run_infrastructure_connection_check(
    connection_id: str,
    connections: InfrastructureConnectionService = Depends(get_infrastructure_connection_service),
    factory: InfrastructureFactory = Depends(get_infrastructure_factory),
) -> ConnectionStatus:
    with infrastructure_errors_to_http():
        return await run_infrastructure_connection_test(
            connection_id, connections=connections, factory=factory
        )


@router.get("/defaults", response_model=InfrastructureDefaultsView)
async def get_infrastructure_defaults(
    connections: InfrastructureConnectionService = Depends(get_infrastructure_connection_service),
) -> InfrastructureDefaultsView:
    with infrastructure_errors_to_http():
        return await connections.defaults_view()


@router.put("/defaults", response_model=InfrastructureChange)
async def update_infrastructure_defaults(
    request: UpdateInfrastructureDefaultsRequest,
    background_tasks: BackgroundTasks,
    settings: Settings = Depends(get_settings),
    connections: InfrastructureConnectionService = Depends(get_infrastructure_connection_service),
    resolver: InfrastructureResolver = Depends(get_infrastructure_resolver),
    factory: InfrastructureFactory = Depends(get_infrastructure_factory),
    tracker: DatabaseCopyTracker = Depends(get_database_copy_tracker),
    reindex: KnowledgeBaseReindex = Depends(get_knowledge_base_reindex),
    call_settings: ModelCallSettingsService = Depends(get_model_call_settings_service),
) -> InfrastructureChange:
    with infrastructure_errors_to_http():
        return await apply_infrastructure_defaults(
            request,
            connections=connections,
            resolver=resolver,
            factory=factory,
            tracker=tracker,
            testsets_directory=settings.evaluation_testsets_directory,
            reindex=reindex,
            reload_call_settings=call_settings.reload,
            schedule=background_tasks.add_task,
        )


@router.get("/database-copy", response_model=DatabaseCopyStatus | None)
def get_database_copy_status(
    tracker: DatabaseCopyTracker = Depends(get_database_copy_tracker),
) -> DatabaseCopyStatus | None:
    return tracker.latest()
