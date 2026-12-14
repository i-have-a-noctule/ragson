import asyncio
from collections.abc import Awaitable, Callable

from fastapi import APIRouter, Depends, FastAPI, Request

from ragson_sdk.core.managed_client import ManagedClient
from ragson_server.api.schemas import HealthStatus
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.infrastructure.errors import (
    InfrastructureUnavailableError,
    MissingInfrastructureConnectionError,
)
from ragson_server.application.knowledge_bases.registry import KnowledgeBaseBootstrapTracker
from ragson_server.composition import (
    get_app_database,
    get_client_leases,
    get_graph_store,
    get_knowledge_base_bootstrap_tracker,
    get_lexical_store,
    get_vector_store,
    leased_client,
)

health_router = APIRouter(tags=["health"])

UNREACHABLE_CLIENT_ERRORS = (InfrastructureUnavailableError, MissingInfrastructureConnectionError)


async def _is_reachable(
    app: FastAPI,
    provider: Callable[[ClientLeases], Awaitable[ManagedClient | None]],
    leases: ClientLeases,
) -> bool | None:
    """None for a store that is not configured."""
    try:
        client = await leased_client(app, provider, leases)
    except UNREACHABLE_CLIENT_ERRORS:
        return False
    return None if client is None else await client.is_reachable()


@health_router.get("/health", response_model=HealthStatus)
async def health(
    request: Request,
    leases: ClientLeases = Depends(get_client_leases),
    knowledge_base_bootstrap: KnowledgeBaseBootstrapTracker = Depends(
        get_knowledge_base_bootstrap_tracker
    ),
) -> HealthStatus:
    vector_store, database, graph_store, lexical_store = await asyncio.gather(
        _is_reachable(request.app, get_vector_store, leases),
        _is_reachable(request.app, get_app_database, leases),
        _is_reachable(request.app, get_graph_store, leases),
        _is_reachable(request.app, get_lexical_store, leases),
    )
    is_healthy = bool(vector_store and database and lexical_store) and graph_store is not False
    return HealthStatus(
        status="ok" if is_healthy else "degraded",
        vector_store=bool(vector_store),
        database=bool(database),
        graph_store=graph_store,
        lexical_store=bool(lexical_store),
        knowledge_bases=knowledge_base_bootstrap.state,
    )
