from fastapi import APIRouter, Depends, Request

from ragson_sdk.core.managed_client import ManagedClient
from ragson_server.api.schemas import HealthStatus
from ragson_server.application.infrastructure.errors import (
    InfrastructureUnavailableError,
    MissingInfrastructureConnectionError,
)
from ragson_server.application.knowledge_bases.registry import KnowledgeBaseBootstrapTracker
from ragson_server.composition import (
    get_app_database,
    get_graph_store,
    get_knowledge_base_bootstrap_tracker,
    get_lexical_store,
    get_vector_store,
    overridden_provider,
)

health_router = APIRouter(tags=["health"])

UNREACHABLE_CLIENT_ERRORS = (InfrastructureUnavailableError, MissingInfrastructureConnectionError)


def client_reachability(client: ManagedClient | None) -> bool | None:
    return None if client is None else client.is_reachable()


def vector_store_reachable(request: Request) -> bool:
    try:
        vector_store = overridden_provider(request.app, get_vector_store)()
    except UNREACHABLE_CLIENT_ERRORS:
        return False
    return bool(client_reachability(vector_store))


def database_reachable(request: Request) -> bool:
    try:
        app_database = overridden_provider(request.app, get_app_database)()
    except UNREACHABLE_CLIENT_ERRORS:
        return False
    return bool(client_reachability(app_database))


def graph_store_reachable(request: Request) -> bool | None:
    try:
        graph_store = overridden_provider(request.app, get_graph_store)()
    except UNREACHABLE_CLIENT_ERRORS:
        return False
    return client_reachability(graph_store)


def lexical_store_reachable(request: Request) -> bool:
    try:
        lexical_store = overridden_provider(request.app, get_lexical_store)()
    except UNREACHABLE_CLIENT_ERRORS:
        return False
    return bool(client_reachability(lexical_store))


@health_router.get("/health", response_model=HealthStatus)
def health(
    *,
    vector_store_is_reachable: bool = Depends(vector_store_reachable),
    database_is_reachable: bool = Depends(database_reachable),
    graph_store_is_reachable: bool | None = Depends(graph_store_reachable),
    lexical_store_is_reachable: bool = Depends(lexical_store_reachable),
    knowledge_base_bootstrap: KnowledgeBaseBootstrapTracker = Depends(
        get_knowledge_base_bootstrap_tracker
    ),
) -> HealthStatus:
    is_healthy = (
        vector_store_is_reachable
        and database_is_reachable
        and graph_store_is_reachable is not False
        and lexical_store_is_reachable
    )
    return HealthStatus(
        status="ok" if is_healthy else "degraded",
        vector_store=vector_store_is_reachable,
        database=database_is_reachable,
        graph_store=graph_store_is_reachable,
        lexical_store=lexical_store_is_reachable,
        knowledge_bases=knowledge_base_bootstrap.state,
    )
