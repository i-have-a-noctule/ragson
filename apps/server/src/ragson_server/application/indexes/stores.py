from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from functools import partial

from ragson_sdk.core.fan_out import fan_out
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.naming import lexical_collection_name_for
from ragson_server.application.connections.client_leases import ClientLeases
from ragson_server.application.connections.schemas import ConnectionKey, ConnectionView
from ragson_server.application.infrastructure.connection_testing import UNREACHABLE_ERROR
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
from ragson_server.infrastructure.connections.schemas import (
    ConnectionCheck,
    ConnectionState,
    ConnectionStatus,
)
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

SKIPPED_CONNECTION_STATES = frozenset({ConnectionState.LOCKED, ConnectionState.UNSUPPORTED})
# A store can stop at any time (a stopped container), so a saved status is trusted only this long;
# after that one ping, shared by every request, decides again and is saved as the new status.
STATUS_TRUSTED_FOR = timedelta(seconds=15)


def _is_recent(status: ConnectionStatus, now: datetime) -> bool:
    return status.checked_at is not None and now - status.checked_at < STATUS_TRUSTED_FOR


def _reachability_status(*, is_reachable: bool, checked_at: datetime) -> ConnectionStatus:
    return ConnectionStatus(
        state=ConnectionState.OK if is_reachable else ConnectionState.FAILING,
        checked_at=checked_at,
        checks=(
            ConnectionCheck(
                check_name=InfrastructureKind.VECTOR_STORE.value,
                succeeded=is_reachable,
                error=None if is_reachable else UNREACHABLE_ERROR,
            ),
        ),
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
        """Every vector store that answers, the active one first.

        A store whose saved status is older than `STATUS_TRUSTED_FOR` is pinged, and the answer is
        saved, so a stopped store drops out of every listing and shows as failing on Storage, and
        it comes back once it answers again.
        """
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
        now = datetime.now(UTC)
        candidates: list[tuple[ConnectionView, VectorStoreTarget]] = []
        for view in views:
            is_known_failing = view.status.state is ConnectionState.FAILING and _is_recent(
                view.status, now
            )
            if view.status.state in SKIPPED_CONNECTION_STATES or is_known_failing:
                self._log_skipped(view.connection_id, f"the connection is {view.status.state}")
                continue
            try:
                target = await self._target(
                    await self._connections.get_connection(view.connection_id),
                    is_active=view.connection_id == active_connection_id,
                )
            except InfrastructureUnavailableError as error:
                self._log_skipped(view.connection_id, str(error))
                continue
            candidates.append((view, target))
        answers = await fan_out(
            [partial(self._answers, view, target, now) for view, target in candidates]
        )
        return [
            target for (_, target), answered in zip(candidates, answers, strict=True) if answered
        ]

    async def _answers(
        self, view: ConnectionView, target: VectorStoreTarget, now: datetime
    ) -> bool:
        if view.status.state is ConnectionState.OK and _is_recent(view.status, now):
            return True
        is_reachable = await target.store.is_reachable()
        await self._connections.save_status(
            view.connection_id,
            _reachability_status(is_reachable=is_reachable, checked_at=datetime.now(UTC)),
        )
        if not is_reachable:
            self._log_skipped(view.connection_id, "the store did not answer")
        return is_reachable

    async def unreachable_connection_ids(self) -> frozenset[str]:
        """The vector stores that `every_target` left out, read from their saved status."""
        return frozenset(
            view.connection_id
            for view in await self._connections.list_connections()
            if view.kind is InfrastructureKind.VECTOR_STORE
            and (
                view.status.state in SKIPPED_CONNECTION_STATES
                or view.status.state is ConnectionState.FAILING
            )
        )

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
