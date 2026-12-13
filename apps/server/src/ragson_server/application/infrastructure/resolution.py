from collections.abc import Awaitable, Callable
from dataclasses import replace

from ragson_sdk.strategies.schemas import StrategyRequirement
from ragson_server.application.connections.schemas import ConnectionKey
from ragson_server.application.infrastructure.errors import MissingInfrastructureConnectionError
from ragson_server.application.infrastructure.schemas import (
    ResolvedInfrastructureKey,
    StoreProvenance,
)
from ragson_server.application.infrastructure.service import InfrastructureConnectionService
from ragson_server.application.strategies.schemas import satisfied_requirements_of
from ragson_server.infrastructure.catalogs.schemas import InfrastructureKind

STORE_KINDS = (
    InfrastructureKind.VECTOR_STORE,
    InfrastructureKind.LEXICAL_STORE,
    InfrastructureKind.GRAPH_STORE,
)

ServerVersionReader = Callable[[InfrastructureKind, ConnectionKey], Awaitable[str | None]]


class InfrastructureResolver:
    def __init__(self, *, connections: InfrastructureConnectionService) -> None:
        self._connections = connections

    async def resolve(self, kind: InfrastructureKind) -> ConnectionKey | None:
        connection_id = await self._connections.active_connection_id(kind)
        if connection_id is None:
            return None
        return ConnectionKey(
            connection_id=connection_id, revision=await self._connections.revision_of(connection_id)
        )

    async def resolve_required(self, kind: InfrastructureKind) -> ConnectionKey:
        key = await self.resolve(kind)
        if key is None:
            raise MissingInfrastructureConnectionError(kind=kind)
        return key

    async def resolve_strategy_key(self) -> ResolvedInfrastructureKey:
        return ResolvedInfrastructureKey(
            vector_store=await self.resolve_required(InfrastructureKind.VECTOR_STORE),
            graph_store=await self.resolve(InfrastructureKind.GRAPH_STORE),
            lexical_store=await self.resolve_required(InfrastructureKind.LEXICAL_STORE),
        )

    async def strategy_key_with_vector_store(self, connection_id: str) -> ResolvedInfrastructureKey:
        return replace(
            await self.resolve_strategy_key(),
            vector_store=ConnectionKey(
                connection_id=connection_id,
                revision=await self._connections.revision_of(connection_id),
            ),
        )

    async def stores_used(
        self, server_version_of: ServerVersionReader
    ) -> tuple[StoreProvenance, ...]:
        active_stores = [(kind, await self.resolve(kind)) for kind in STORE_KINDS]
        return tuple(
            [
                await self._store_provenance(kind, key, server_version_of)
                for kind, key in active_stores
                if key is not None
            ]
        )

    async def _store_provenance(
        self, kind: InfrastructureKind, key: ConnectionKey, server_version_of: ServerVersionReader
    ) -> StoreProvenance:
        connection = await self._connections.get_connection(key.connection_id)
        return StoreProvenance(
            kind=kind,
            connection_id=key.connection_id,
            store_type=connection.infrastructure_type,
            display_name=connection.display_name,
            server_version=await server_version_of(kind, key),
        )

    async def satisfied_strategy_requirements(
        self, *, has_default_reranker: bool
    ) -> frozenset[StrategyRequirement]:
        """`has_default_reranker` comes from the provider layer: a rerank or a decision model."""
        graph_store_configured = (
            await self._connections.active_connection_id(InfrastructureKind.GRAPH_STORE) is not None
        )
        return satisfied_requirements_of(
            has_reranker=has_default_reranker, has_graph_store=graph_store_configured
        )
