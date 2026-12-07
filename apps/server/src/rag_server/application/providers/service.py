from collections.abc import Sequence
from operator import attrgetter
from typing import ClassVar, override

from rag_server.application.connections.schemas import ConnectionDraft
from rag_server.application.connections.service import ConnectionService, ConnectionWithStatus
from rag_server.application.providers.adapters.registry import provider_adapter_for
from rag_server.application.providers.errors import (
    CapabilityNotEnabledError,
    LocalModelInUseError,
    ModelNotFoundError,
)
from rag_server.application.providers.model_verification import ModelVerifier
from rag_server.application.providers.role_schemas import (
    ROLE_CAPABILITY,
    ProviderRole,
    ProviderSelection,
)
from rag_server.application.providers.role_settings import role_settings
from rag_server.application.providers.schemas import (
    ModelVerification,
    ModelVerificationStatus,
    ProviderConnectionView,
    ResolvedRoleKey,
    RoleDefault,
    RoleDefaultsView,
    UpdateRoleDefaultsRequest,
)
from rag_server.config import Settings
from rag_server.infrastructure.catalogs.provider_catalog import PROVIDER_CATALOG, provider_type_spec
from rag_server.infrastructure.catalogs.schemas import (
    ProviderCapability,
    ProviderConnection,
    ProviderType,
    ProviderTypeSpec,
)
from rag_server.infrastructure.connections.base import ConnectionStore
from rag_server.infrastructure.connections.builtin_connections import builtin_connection
from rag_server.infrastructure.connections.errors import (
    InvalidConnectionConfigurationError,
    SecretsStorageUnavailableError,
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
from rag_server.infrastructure.local_models.errors import LocalModelNotDownloadedError
from rag_server.infrastructure.local_models.local_model_manager import LocalModelManager
from rag_server.logging_config import get_logger

logger = get_logger(__name__)

LOCAL_CONNECTION_NAME = "local"
NO_ROLE_DEFAULT = RoleDefault(selection=None, source="none")
USABLE_DEFAULT_SOURCES = frozenset({"user", "environment"})
BROKEN_DEFAULT_ERRORS = (
    UnknownConnectionError,
    CapabilityNotEnabledError,
    SecretsStorageUnavailableError,
    LocalModelNotDownloadedError,
    ModelNotFoundError,
)


def local_connection() -> DiscoveredConnection:
    return builtin_connection(
        name=LOCAL_CONNECTION_NAME,
        connection_type=ProviderType.LOCAL.value,
        display_name=PROVIDER_CATALOG[ProviderType.LOCAL].display_name,
        settings={},
    )


LOCAL_CONNECTION_ID = local_connection().connection_id


class ProviderConnectionService(
    ConnectionService[ProviderConnection, ProviderConnectionView, ProviderTypeSpec]
):
    domain: ClassVar[ConnectionDomain] = ConnectionDomain.PROVIDER

    def __init__(
        self,
        *,
        settings: Settings,
        store: ConnectionStore,
        cipher: SecretCipher | None,
        environment_connections: Sequence[DiscoveredConnection],
        local_models: LocalModelManager,
        model_verifier: ModelVerifier,
    ) -> None:
        self._settings = settings
        self._local_models = local_models
        self._model_verifier = model_verifier
        super().__init__(
            store=store,
            cipher=cipher,
            discovered_connections=[
                local_connection(),
                *sorted(environment_connections, key=attrgetter("connection_type")),
            ],
        )

    def default_selection(self, role: ProviderRole) -> RoleDefault:
        stored_default = self._stored_role_defaults().get(role)
        if stored_default is not None:
            return RoleDefault(selection=stored_default, source="user")
        return self._environment_default(role)

    def role_defaults_view(self) -> RoleDefaultsView:
        role_defaults = self._effective_role_defaults()
        verifications: dict[ProviderRole, ModelVerification] = {}
        for role, role_default in role_defaults.items():
            if role_default.selection is None:
                continue
            verification = self.verify_selection(role, role_default.selection)
            if verification is not None:
                verifications[role] = verification
        return RoleDefaultsView(
            defaults={role: role_default.selection for role, role_default in role_defaults.items()},
            sources={role: role_default.source for role, role_default in role_defaults.items()},
            verifications=verifications,
        )

    def update_role_defaults(self, request: UpdateRoleDefaultsRequest) -> RoleDefaultsView:
        for role, selection in request.defaults.items():
            if selection is not None:
                self.validate_selection(role, selection)
        for role, selection in request.defaults.items():
            if selection is None:
                self._store.clear_default(self.domain, role.value)
                continue
            self._store.save_default(
                self.domain,
                ConnectionDefault(
                    slot=role.value, connection_id=selection.connection_id, model=selection.model
                ),
            )
        logger.info(
            "provider_role_defaults_updated", roles=sorted(role.value for role in request.defaults)
        )
        return self.role_defaults_view()

    def validate_selection(
        self, role: ProviderRole, selection: ProviderSelection
    ) -> ResolvedRoleKey:
        connection = self.get_connection(selection.connection_id)
        if self.connection_status(connection.connection_id).state is ConnectionState.LOCKED:
            raise SecretsStorageUnavailableError(
                f"connection {connection.connection_id} is locked; set PROVIDER_SECRETS_MASTER_KEYS"
            )
        required_capability = ROLE_CAPABILITY[role]
        reranks_with_llm = self._reranks_with_llm(role, connection)
        lacks_required_capability = (
            required_capability not in connection.enabled_capabilities and not reranks_with_llm
        )
        if lacks_required_capability:
            raise CapabilityNotEnabledError(
                connection_id=connection.connection_id, capability=required_capability
            )
        adapter = provider_adapter_for(connection.provider_type)
        is_missing_local_model = (
            adapter.requires_downloaded_model
            and not self._local_models.is_downloaded(selection.model)
        )
        if is_missing_local_model:
            raise LocalModelNotDownloadedError(model_id=selection.model)
        verification = self._verification(role, connection, selection.model)
        if verification.status is ModelVerificationStatus.NOT_FOUND:
            raise ModelNotFoundError(model=selection.model, reason=verification.reason or "")
        return ResolvedRoleKey(
            connection_id=connection.connection_id,
            revision=connection.revision,
            model=selection.model,
            via_fallback=reranks_with_llm,
        )

    def verify_selection(
        self, role: ProviderRole, selection: ProviderSelection
    ) -> ModelVerification | None:
        try:
            connection = self.get_connection(selection.connection_id)
        except UnknownConnectionError:
            return None
        return self._verification(role, connection, selection.model)

    def _verification(
        self, role: ProviderRole, connection: ProviderConnection, model: str
    ) -> ModelVerification:
        capability = (
            ProviderCapability.LLM
            if self._reranks_with_llm(role, connection)
            else ROLE_CAPABILITY[role]
        )
        return self._model_verifier.verify(connection.provider_type, capability, model)

    @staticmethod
    def _reranks_with_llm(role: ProviderRole, connection: ProviderConnection) -> bool:
        return (
            role is ProviderRole.RERANK
            and ProviderCapability.RERANK not in connection.enabled_capabilities
            and ProviderCapability.LLM in connection.enabled_capabilities
        )

    def default_models_for_connection(self, connection_id: str) -> dict[ProviderCapability, str]:
        models_by_capability: dict[ProviderCapability, str] = {}
        for role, role_default in self._effective_role_defaults().items():
            selection = role_default.selection
            if selection is not None and selection.connection_id == connection_id:
                models_by_capability.setdefault(ROLE_CAPABILITY[role], selection.model)
        return models_by_capability

    def ensure_local_model_unreferenced(self, model_id: str) -> None:
        referencing_roles = [
            role
            for role in ProviderRole
            if (selection := self.default_selection(role).selection) is not None
            and selection.connection_id == LOCAL_CONNECTION_ID
            and selection.model == model_id
        ]
        if referencing_roles:
            raise LocalModelInUseError(model_id=model_id, roles=referencing_roles)

    @override
    def _type_spec(self, connection_type: str) -> ProviderTypeSpec:
        return provider_type_spec(connection_type)

    @override
    def _validated_draft(self, draft: ConnectionDraft, spec: ProviderTypeSpec) -> tuple[str, ...]:
        if not provider_adapter_for(spec.provider_type).allows_user_connections:
            raise InvalidConnectionConfigurationError(
                f"{LOCAL_CONNECTION_ID} is builtin; local connections cannot be created"
            )
        return self._validated_capabilities(draft.enabled_capabilities, spec)

    @override
    def _validated_capabilities(
        self, enabled_capabilities: tuple[str, ...], spec: ProviderTypeSpec
    ) -> tuple[str, ...]:
        supported_capabilities = {capability.value for capability in spec.capabilities}
        unsupported_capabilities = set(enabled_capabilities) - supported_capabilities
        if unsupported_capabilities:
            unsupported_list = ", ".join(sorted(unsupported_capabilities))
            raise InvalidConnectionConfigurationError(
                f"{spec.provider_type} does not support: {unsupported_list}"
            )
        return tuple(sorted(set(enabled_capabilities)))

    @override
    def _connection_from_stored(self, stored: StoredConnection) -> ProviderConnection:
        return ProviderConnection(
            connection_id=stored.connection_id,
            provider_type=ProviderType(stored.connection_type),
            display_name=stored.display_name,
            source=ConnectionSource.USER,
            enabled_capabilities=frozenset(
                ProviderCapability(capability) for capability in stored.enabled_capabilities
            ),
            settings=stored.settings,
            secret_hints=stored.secret_hints,
            revision=stored.revision,
            created_at=stored.created_at,
            updated_at=stored.updated_at,
        )

    @override
    def _connection_from_discovered(self, discovered: DiscoveredConnection) -> ProviderConnection:
        spec = provider_type_spec(discovered.connection_type)
        return ProviderConnection(
            connection_id=discovered.connection_id,
            provider_type=spec.provider_type,
            display_name=discovered.display_name,
            source=discovered.source,
            enabled_capabilities=spec.capabilities,
            settings=discovered.settings,
            secret_hints=discovered.secret_hints,
        )

    @override
    def _views(
        self, connections: Sequence[ConnectionWithStatus[ProviderConnection]]
    ) -> tuple[ProviderConnectionView, ...]:
        roles_by_connection = self._default_roles_by_connection()
        return tuple(
            self._view(connection, status, roles_by_connection.get(connection.connection_id, []))
            for connection, status in connections
        )

    @override
    def _read_only_status(
        self, connection_id: str, stored_status: ConnectionStatus | None
    ) -> ConnectionStatus:
        if connection_id != LOCAL_CONNECTION_ID:
            return super()._read_only_status(connection_id, stored_status)
        has_downloaded_model = any(
            self._local_models.is_downloaded(local_model.model_id)
            for local_model in self._local_models.list_models()
        )
        return ConnectionStatus(
            state=ConnectionState.OK if has_downloaded_model else ConnectionState.UNVERIFIED
        )

    def _stored_role_defaults(self) -> dict[ProviderRole, ProviderSelection]:
        return {
            ProviderRole(stored_default.slot): ProviderSelection(
                connection_id=stored_default.connection_id, model=stored_default.model or ""
            )
            for stored_default in self._store.list_defaults(self.domain)
            if stored_default.model
        }

    def _environment_default(self, role: ProviderRole) -> RoleDefault:
        configured = role_settings(self._settings, role)
        if not configured.model:
            return NO_ROLE_DEFAULT
        if configured.connection_id:
            return self._environment_default_for_connection(
                configured.connection_id, configured.model
            )
        if role is ProviderRole.JUDGE_LLM:
            return NO_ROLE_DEFAULT
        shared_default = self._environment_default_for_connection(
            self._settings.default_connection_id, configured.model
        )
        shared_connection_supports_role = shared_default.selection is not None and (
            ROLE_CAPABILITY[role]
            in self.get_connection(shared_default.selection.connection_id).enabled_capabilities
        )
        return shared_default if shared_connection_supports_role else NO_ROLE_DEFAULT

    def _environment_default_for_connection(self, connection_id: str, model: str) -> RoleDefault:
        try:
            self.get_connection(connection_id)
        except UnknownConnectionError:
            return NO_ROLE_DEFAULT
        return RoleDefault(
            selection=ProviderSelection(connection_id=connection_id, model=model),
            source="environment",
        )

    def _effective_role_defaults(self) -> dict[ProviderRole, RoleDefault]:
        role_defaults = {role: self._checked_default(role) for role in ProviderRole}
        llm_default = role_defaults[ProviderRole.LLM].selection
        judge_falls_back_to_llm = (
            role_defaults[ProviderRole.JUDGE_LLM].selection is None and llm_default is not None
        )
        if judge_falls_back_to_llm and llm_default is not None:
            llm_from_environment = role_defaults[ProviderRole.LLM].source == "environment"
            judge_model = (
                self._settings.judge_model
                if llm_from_environment and self._settings.judge_model
                else llm_default.model
            )
            role_defaults[ProviderRole.JUDGE_LLM] = RoleDefault(
                selection=ProviderSelection(
                    connection_id=llm_default.connection_id, model=judge_model
                ),
                source="fallback",
            )
        rerank_falls_back_to_llm = (
            role_defaults[ProviderRole.RERANK].selection is None and llm_default is not None
        )
        if rerank_falls_back_to_llm:
            role_defaults[ProviderRole.RERANK] = RoleDefault(selection=None, source="fallback")
        return role_defaults

    def _checked_default(self, role: ProviderRole) -> RoleDefault:
        role_default = self.default_selection(role)
        if role_default.selection is None:
            return role_default
        try:
            self.validate_selection(role, role_default.selection)
        except BROKEN_DEFAULT_ERRORS:
            return RoleDefault(selection=role_default.selection, source="broken")
        return role_default

    def _default_roles_by_connection(self) -> dict[str, list[ProviderRole]]:
        roles_by_connection: dict[str, list[ProviderRole]] = {}
        for role, role_default in self._effective_role_defaults().items():
            selection = role_default.selection
            is_usable_default = (
                selection is not None and role_default.source in USABLE_DEFAULT_SOURCES
            )
            if is_usable_default and selection is not None:
                roles_by_connection.setdefault(selection.connection_id, []).append(role)
        return roles_by_connection

    def _view(
        self,
        connection: ProviderConnection,
        status: ConnectionStatus,
        default_for_roles: list[ProviderRole],
    ) -> ProviderConnectionView:
        spec = provider_type_spec(connection.provider_type)
        return ProviderConnectionView(
            connection_id=connection.connection_id,
            provider_type=connection.provider_type,
            provider_display_name=spec.display_name,
            display_name=connection.display_name,
            source=connection.source,
            editable=connection.editable,
            capabilities=sorted(spec.capabilities),
            enabled_capabilities=sorted(connection.enabled_capabilities),
            settings=connection.settings,
            secret_hints=connection.secret_hints,
            status=status,
            default_for_roles=default_for_roles,
            created_at=connection.created_at,
            updated_at=connection.updated_at,
        )
