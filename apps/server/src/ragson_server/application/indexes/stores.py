from dataclasses import dataclass

from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.naming import lexical_collection_name_for
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.connections.schemas import ConnectionKey
from ragson_server.application.infrastructure.errors import (
    InfrastructureKindMismatchError,
    InfrastructureUnavailableError,
    MissingInfrastructureConnectionError,
)
from ragson_server.application.infrastructure.factory import InfrastructureFactory
from ragson_server.application.infrastructure.resolution import InfrastructureResolver
from ragson_server.application.infrastructure.schemas import (
    ResolvedInfrastructureKey,
    StoreProvenance,
)
from ragson_server.application.infrastructure.service import InfrastructureConnectionService
from ragson_server.infrastructure.catalogs.schemas import (
    InfrastructureConnection,
    InfrastructureKind,
    InfrastructureType,
)
from ragson_server.infrastructure.connections.schemas import ConnectionState
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

SKIPPED_CONNECTION_STATES = frozenset(
    {ConnectionState.FAILING, ConnectionState.LOCKED, ConnectionState.UNSUPPORTED}
)


@dataclass(frozen=True)
class VectorStoreTarget:
    connection_id: str
    display_name: str
    infrastructure_type: InfrastructureType
    is_active: bool
    store: VectorStore

    def lexical_collection_for(self, vector_collection: str) -> str:
        return lexical_collection_name_for(vector_collection, self.connection_id)

    async def provenance(self) -> StoreProvenance:
        return StoreProvenance(
            kind=InfrastructureKind.VECTOR_STORE,
            connection_id=self.connection_id,
            store_type=self.infrastructure_type,
            display_name=self.display_name,
            server_version=await self.store.server_version(),
        )


class VectorStoreTargets:
    """Every vector store connection an index can live in; the active one is only the default."""

    def __init__(
        self,
        *,
        connections: InfrastructureConnectionService,
        factory: InfrastructureFactory,
        resolver: InfrastructureResolver,
        leases: ClientLeases,
    ) -> None:
        self._connections = connections
        self._factory = factory
        self._resolver = resolver
        self._leases = leases

    async def every_target(self) -> list[VectorStoreTarget]:
        """Every vector store that is not failing, the active one first."""
        active_connection_id = await self._connections.active_connection_id(
            InfrastructureKind.VECTOR_STORE
        )
        views = sorted(
            (
                view
                for view in await self._connections.list_connections()
                if view.kind is InfrastructureKind.VECTOR_STORE
            ),
            key=lambda view: view.connection_id != active_connection_id,
        )
        targets: list[VectorStoreTarget] = []
        for view in views:
            if view.status.state in SKIPPED_CONNECTION_STATES:
                self._log_skipped(view.connection_id, f"the connection is {view.status.state}")
                continue
            try:
                targets.append(
                    await self._target(
                        await self._connections.get_connection(view.connection_id),
                        is_active=view.connection_id == active_connection_id,
                    )
                )
            except InfrastructureUnavailableError as error:
                self._log_skipped(view.connection_id, str(error))
        return targets

    async def target(self, connection_id: str | None) -> VectorStoreTarget:
        """The named vector store, or the active one for None."""
        active_connection_id = await self._connections.active_connection_id(
            InfrastructureKind.VECTOR_STORE
        )
        chosen_connection_id = connection_id or active_connection_id
        if chosen_connection_id is None:
            raise MissingInfrastructureConnectionError(kind=InfrastructureKind.VECTOR_STORE)
        connection = await self._connections.get_connection(chosen_connection_id)
        if connection.kind is not InfrastructureKind.VECTOR_STORE:
            raise InfrastructureKindMismatchError(
                connection_id=chosen_connection_id, kind=InfrastructureKind.VECTOR_STORE
            )
        return await self._target(
            connection, is_active=chosen_connection_id == active_connection_id
        )

    async def infrastructure_key(self, target: VectorStoreTarget) -> ResolvedInfrastructureKey:
        return await self._resolver.strategy_key_with_vector_store(target.connection_id)

    async def _target(
        self, connection: InfrastructureConnection, *, is_active: bool
    ) -> VectorStoreTarget:
        key = ConnectionKey(connection_id=connection.connection_id, revision=connection.revision)
        return VectorStoreTarget(
            connection_id=connection.connection_id,
            display_name=connection.display_name,
            infrastructure_type=connection.infrastructure_type,
            is_active=is_active,
            store=await self._factory.vector_store(key, self._leases),
        )

    def _log_skipped(self, connection_id: str, reason: str) -> None:
        logger.warning(
            "vector_store_skipped_in_index_listing", connection_id=connection_id, reason=reason
        )
