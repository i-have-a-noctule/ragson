from collections.abc import Mapping, Sequence
from operator import attrgetter
from typing import ClassVar, override

from rag_server.application.connections.schemas import ConnectionDraft
from rag_server.application.connections.service import ConnectionService, ConnectionWithStatus
from rag_server.application.infrastructure.errors import (
    ActiveInfrastructureConnectionError,
    InfrastructureKindMismatchError,
    InfrastructureVersionNotSupportedError,
)
from rag_server.application.infrastructure.schemas import (
    ActiveConnectionChange,
    InfrastructureConnectionView,
    InfrastructureDefault,
    InfrastructureDefaultsView,
)
from rag_server.config import Settings
from rag_server.infrastructure.catalogs.infrastructure_catalog import infrastructure_type_spec
from rag_server.infrastructure.catalogs.schemas import (
    InfrastructureConnection,
    InfrastructureKind,
    InfrastructureType,
    InfrastructureTypeSpec,
)
from rag_server.infrastructure.connections.base import ConnectionStore
from rag_server.infrastructure.connections.builtin_connections import builtin_connection_id
from rag_server.infrastructure.connections.environment_connections import (
    environment_connection_id,
)
from rag_server.infrastructure.connections.errors import (
    InvalidConnectionConfigurationError,
    LockedConnectionError,
    UnknownConnectionError,
)
from rag_server.infrastructure.connections.schemas import (
    ConnectionDefault,
    ConnectionDomain,
    ConnectionSource,
    ConnectionState,
    ConnectionStatus,
    DiscoveredConnection,
    StoredConnection,
)
from rag_server.infrastructure.connections.secret_cipher import SecretCipher
from rag_server.logging_config import get_logger

logger = get_logger(__name__)

CHROMA_CONNECTION_ID = builtin_connection_id(InfrastructureType.CHROMA.value)
SQLITE_CONNECTION_ID = builtin_connection_id(InfrastructureType.SQLITE.value)
SQLITE_FTS5_CONNECTION_ID = builtin_connection_id(InfrastructureType.SQLITE_FTS5.value)
NO_DEFAULT = InfrastructureDefault(connection_id=None, source="none")
BUILTIN_FALLBACKS: dict[InfrastructureKind, str] = {
    InfrastructureKind.VECTOR_STORE: CHROMA_CONNECTION_ID,
    InfrastructureKind.DATABASE: SQLITE_CONNECTION_ID,
    InfrastructureKind.LEXICAL_STORE: SQLITE_FTS5_CONNECTION_ID,
}
EXPLICIT_CHROMA_CONNECTION_ID = environment_connection_id(InfrastructureType.CHROMA.value)
# The MongoDB app database was removed; connections saved for it would no longer load.
RETIRED_INFRASTRUCTURE_TYPES = frozenset({"mongodb"})
UNUSABLE_DEFAULT_ERRORS = (
    UnknownConnectionError,
    InfrastructureKindMismatchError,
    LockedConnectionError,
    InfrastructureVersionNotSupportedError,
)


class InfrastructureConnectionService(
    ConnectionService[
        InfrastructureConnection, InfrastructureConnectionView, InfrastructureTypeSpec
    ]
):
    domain: ClassVar[ConnectionDomain] = ConnectionDomain.INFRASTRUCTURE

    def __init__(
        self,
        *,
        settings: Settings,
        store: ConnectionStore,
        cipher: SecretCipher | None,
        environment_connections: Sequence[DiscoveredConnection],
        builtin_connections: Sequence[DiscoveredConnection],
    ) -> None:
        self._settings = settings
        self._reported_broken_defaults: set[tuple[InfrastructureKind, str]] = set()
        self._environment_connection_ids = tuple(
            connection.connection_id for connection in environment_connections
        )
        super().__init__(
            store=store,
            cipher=cipher,
            discovered_connections=[
                *builtin_connections,
                *sorted(environment_connections, key=attrgetter("connection_type")),
            ],
        )

    def remove_retired_connections(self) -> tuple[str, ...]:
        retired_stored_ids = tuple(
            stored.connection_id
            for stored in self._store.list_connections(self.domain)
            if stored.connection_type in RETIRED_INFRASTRUCTURE_TYPES
        )
        retired_environment_ids = {
            environment_connection_id(connection_type)
            for connection_type in RETIRED_INFRASTRUCTURE_TYPES
        }
        retired_ids = {*retired_stored_ids, *retired_environment_ids}
        for stored_default in self._store.list_defaults(self.domain):
            if stored_default.connection_id in retired_ids:
                self._store.clear_default(self.domain, stored_default.slot)
        for connection_id in retired_stored_ids:
            self._store.delete_connection(self.domain, connection_id)
        return retired_stored_ids

    def kind_default(self, kind: InfrastructureKind) -> InfrastructureDefault:
        stored_connection_id = self._stored_kind_defaults().get(kind)
        if stored_connection_id is not None:
            if self._is_usable(kind, stored_connection_id):
                return InfrastructureDefault(connection_id=stored_connection_id, source="user")
            self._report_broken_default(kind, stored_connection_id)
        environment_default_id = self._environment_default_setting(kind)
        if environment_default_id is not None and self._is_usable(kind, environment_default_id):
            return InfrastructureDefault(connection_id=environment_default_id, source="environment")
        fallback_connection_id = self._fallback_connection_id(kind)
        if fallback_connection_id is None:
            return NO_DEFAULT
        return InfrastructureDefault(connection_id=fallback_connection_id, source="fallback")

    def active_connection_id(self, kind: InfrastructureKind) -> str | None:
        return self.kind_default(kind).connection_id

    def defaults_view(self) -> InfrastructureDefaultsView:
        kind_defaults = {kind: self.kind_default(kind) for kind in InfrastructureKind}
        return InfrastructureDefaultsView(
            active={
                kind: kind_default.connection_id for kind, kind_default in kind_defaults.items()
            },
            sources={kind: kind_default.source for kind, kind_default in kind_defaults.items()},
        )

    def update_defaults(
        self, active: Mapping[InfrastructureKind, str | None]
    ) -> list[ActiveConnectionChange]:
        for kind, connection_id in active.items():
            if connection_id is not None:
                self._ensure_activatable(kind, connection_id)
        previous_connection_ids = {kind: self.active_connection_id(kind) for kind in active}
        for kind, connection_id in active.items():
            self._save_kind_default(kind, connection_id)
        changes = [
            ActiveConnectionChange(
                kind=kind,
                previous_connection_id=previous_connection_ids[kind],
                current_connection_id=self.active_connection_id(kind),
            )
            for kind in active
        ]
        logger.info(
            "infrastructure_defaults_updated",
            changed_kinds=sorted(change.kind.value for change in changes if change.changed),
        )
        return changes

    @override
    def _type_spec(self, connection_type: str) -> InfrastructureTypeSpec:
        return infrastructure_type_spec(connection_type)

    @override
    def _validated_draft(
        self, draft: ConnectionDraft, spec: InfrastructureTypeSpec
    ) -> tuple[str, ...]:
        if not spec.user_creatable:
            raise InvalidConnectionConfigurationError(
                f"{spec.infrastructure_type} connections are builtin and cannot be created"
            )
        return ()

    @override
    def _after_create(self, connection_id: str, spec: InfrastructureTypeSpec) -> None:
        is_first_of_its_kind = self.active_connection_id(spec.kind) is None
        if is_first_of_its_kind:
            self._save_kind_default(spec.kind, connection_id)
        logger.info(
            "infrastructure_connection_activation",
            connection_id=connection_id,
            activated=is_first_of_its_kind,
        )

    @override
    def _ensure_deletable(self, connection: InfrastructureConnection) -> None:
        if self.active_connection_id(connection.kind) == connection.connection_id:
            raise ActiveInfrastructureConnectionError(
                connection_id=connection.connection_id, kind=connection.kind
            )

    @override
    def _connection_from_stored(self, stored: StoredConnection) -> InfrastructureConnection:
        spec = infrastructure_type_spec(stored.connection_type)
        return InfrastructureConnection(
            connection_id=stored.connection_id,
            infrastructure_type=spec.infrastructure_type,
            kind=spec.kind,
            display_name=stored.display_name,
            source=ConnectionSource.USER,
            settings=stored.settings,
            secret_hints=stored.secret_hints,
            revision=stored.revision,
            created_at=stored.created_at,
            updated_at=stored.updated_at,
        )

    @override
    def _connection_from_discovered(
        self, discovered: DiscoveredConnection
    ) -> InfrastructureConnection:
        spec = infrastructure_type_spec(discovered.connection_type)
        return InfrastructureConnection(
            connection_id=discovered.connection_id,
            infrastructure_type=spec.infrastructure_type,
            kind=spec.kind,
            display_name=discovered.display_name,
            source=discovered.source,
            settings=discovered.settings,
            secret_hints=discovered.secret_hints,
        )

    @override
    def _views(
        self, connections: Sequence[ConnectionWithStatus[InfrastructureConnection]]
    ) -> tuple[InfrastructureConnectionView, ...]:
        active_connection_ids = self._active_connection_ids()
        return tuple(
            self._view(connection, status, active_connection_ids)
            for connection, status in connections
        )

    def _stored_kind_defaults(self) -> dict[InfrastructureKind, str]:
        return {
            InfrastructureKind(stored_default.slot): stored_default.connection_id
            for stored_default in self._store.list_defaults(self.domain)
        }

    def _save_kind_default(self, kind: InfrastructureKind, connection_id: str | None) -> None:
        if connection_id is None:
            self._store.clear_default(self.domain, kind.value)
            return
        self._store.save_default(
            self.domain, ConnectionDefault(slot=kind.value, connection_id=connection_id)
        )

    def _ensure_activatable(self, kind: InfrastructureKind, connection_id: str) -> None:
        connection = self.get_connection(connection_id)
        if connection.kind is not kind:
            raise InfrastructureKindMismatchError(connection_id=connection_id, kind=kind)
        connection_state = self.connection_status(connection_id).state
        if connection_state is ConnectionState.LOCKED:
            raise LockedConnectionError(connection_id=connection_id)
        if connection_state is ConnectionState.UNSUPPORTED:
            raise InfrastructureVersionNotSupportedError(connection_id=connection_id)

    def _is_usable(self, kind: InfrastructureKind, connection_id: str) -> bool:
        try:
            self._ensure_activatable(kind, connection_id)
        except UNUSABLE_DEFAULT_ERRORS:
            return False
        return True

    def _report_broken_default(self, kind: InfrastructureKind, connection_id: str) -> None:
        broken_default = (kind, connection_id)
        if broken_default in self._reported_broken_defaults:
            return
        self._reported_broken_defaults.add(broken_default)
        logger.warning(
            "infrastructure_default_broken", kind=kind.value, connection_id=connection_id
        )

    def _environment_default_setting(self, kind: InfrastructureKind) -> str | None:
        environment_settings = {
            InfrastructureKind.VECTOR_STORE: self._settings.vector_store_connection_id,
            InfrastructureKind.DATABASE: self._settings.database_connection_id,
            InfrastructureKind.GRAPH_STORE: self._settings.graph_store_connection_id,
            InfrastructureKind.LEXICAL_STORE: self._settings.lexical_store_connection_id,
        }
        return environment_settings[kind]

    def _fallback_connection_id(self, kind: InfrastructureKind) -> str | None:
        environment_connection_ids = [
            connection_id
            for connection_id in self._environment_connection_ids
            if self.get_connection(connection_id).kind is kind
        ]
        uses_single_environment_connection = (
            len(environment_connection_ids) == 1
            and environment_connection_ids[0] != EXPLICIT_CHROMA_CONNECTION_ID
        )
        if uses_single_environment_connection:
            return environment_connection_ids[0]
        return BUILTIN_FALLBACKS.get(kind)

    def _active_connection_ids(self) -> set[str]:
        return {
            connection_id
            for kind in InfrastructureKind
            if (connection_id := self.active_connection_id(kind)) is not None
        }

    def _view(
        self,
        connection: InfrastructureConnection,
        status: ConnectionStatus,
        active_connection_ids: set[str],
    ) -> InfrastructureConnectionView:
        spec = infrastructure_type_spec(connection.infrastructure_type)
        return InfrastructureConnectionView(
            connection_id=connection.connection_id,
            infrastructure_type=connection.infrastructure_type,
            type_display_name=spec.display_name,
            kind=connection.kind,
            display_name=connection.display_name,
            source=connection.source,
            editable=connection.editable,
            active=connection.connection_id in active_connection_ids,
            settings=connection.settings,
            secret_hints=connection.secret_hints,
            status=status,
            created_at=connection.created_at,
            updated_at=connection.updated_at,
        )
