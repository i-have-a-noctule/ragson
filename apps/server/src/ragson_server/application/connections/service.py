import asyncio
from abc import ABC, abstractmethod
from collections.abc import Awaitable, Callable, Mapping, Sequence
from datetime import UTC, datetime
from typing import ClassVar, TypeVar, final
from uuid import uuid4

from pydantic import SecretStr

from ragson_server.application.connections.schemas import (
    ConnectionDraft,
    ConnectionPatch,
    ConnectionView,
    SecretRotationReport,
    StoredSecrets,
)
from ragson_server.application.connections.validation import (
    ensure_clearable,
    ensure_required_fields,
    validated_secret_values,
    validated_setting_values,
)
from ragson_server.infrastructure.connections.base import ConnectionStore
from ragson_server.infrastructure.connections.builtin_connections import is_builtin_connection_id
from ragson_server.infrastructure.connections.environment_connections import (
    is_environment_connection_id,
)
from ragson_server.infrastructure.connections.errors import (
    ReadOnlyConnectionError,
    SecretDecryptionError,
    SecretsStorageUnavailableError,
    UnknownConnectionError,
)
from ragson_server.infrastructure.connections.schemas import (
    USER_CONNECTION_PREFIX,
    ConnectionCredentials,
    ConnectionDomain,
    ConnectionState,
    ConnectionStatus,
    ConnectionTypeSpec,
    CredentialFieldKind,
    DiscoveredConnection,
    StoredConnection,
    TypedConnection,
)
from ragson_server.infrastructure.connections.secret_cipher import SecretCipher, secret_hint
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

UNVERIFIED_STATUS = ConnectionStatus(state=ConnectionState.UNVERIFIED)
LOCKED_STATUS = ConnectionStatus(state=ConnectionState.LOCKED)
DRAFT_CONNECTION_ID = f"{USER_CONNECTION_PREFIX}draft"
SECRETS_DISABLED_DETAIL = "UI secrets are disabled; set PROVIDER_SECRETS_MASTER_KEYS to store them"

ConnectionT = TypeVar("ConnectionT", bound=TypedConnection)
ViewT = TypeVar("ViewT", bound=ConnectionView)
TypeSpecT = TypeVar("TypeSpecT", bound=ConnectionTypeSpec)
ConnectionChangeListener = Callable[[str], Awaitable[None]]
ConnectionWithStatus = tuple[ConnectionT, ConnectionStatus]


def is_read_only_connection_id(connection_id: str) -> bool:
    return is_environment_connection_id(connection_id) or is_builtin_connection_id(connection_id)


def _plain_secrets(secrets: Mapping[str, SecretStr]) -> dict[str, str]:
    return {field_name: secret.get_secret_value() for field_name, secret in secrets.items()}


def _keeps_endpoint(
    spec: ConnectionTypeSpec,
    stored: StoredConnection,
    connection_type: str,
    settings: Mapping[str, str],
) -> bool:
    # A saved secret is sent only to the endpoint it was saved for, never to a URL typed in a draft.
    url_fields = [
        field_spec.name
        for field_spec in spec.credential_fields
        if field_spec.kind is CredentialFieldKind.URL
    ]
    return stored.connection_type == connection_type and all(
        settings.get(field_name) == stored.settings.get(field_name) for field_name in url_fields
    )


class ConnectionService[
    ConnectionT: TypedConnection,
    ViewT: ConnectionView,
    TypeSpecT: ConnectionTypeSpec,
](ABC):
    domain: ClassVar[ConnectionDomain]

    def __init__(
        self,
        *,
        store: ConnectionStore,
        cipher: SecretCipher | None,
        discovered_connections: Sequence[DiscoveredConnection],
    ) -> None:
        self._store = store
        self._cipher = cipher
        self._read_only_credentials = {
            discovered.connection_id: ConnectionCredentials(
                connection=self._connection_from_discovered(discovered),
                secret_values=discovered.secret_values,
            )
            for discovered in discovered_connections
        }
        self._change_listeners: list[ConnectionChangeListener] = []
        self._delete_listeners: list[ConnectionChangeListener] = []
        # An edit writes the whole row, so it must not run beside a replacement of its secrets.
        self._write_lock = asyncio.Lock()

    @property
    @final
    def secrets_storage_available(self) -> bool:
        return self._cipher is not None

    @final
    def add_change_listener(self, listener: ConnectionChangeListener) -> None:
        self._change_listeners.append(listener)

    @final
    def add_delete_listener(self, listener: ConnectionChangeListener) -> None:
        """Called while the row still holds its secrets, so the listener can revoke them."""
        self._delete_listeners.append(listener)

    @final
    async def list_connections(self) -> tuple[ViewT, ...]:
        stored_statuses = await self._store.list_statuses(self.domain)
        read_only = [
            (
                credentials.connection,
                self._read_only_status(
                    credentials.connection.connection_id,
                    stored_statuses.get(credentials.connection.connection_id),
                ),
            )
            for credentials in self._read_only_credentials.values()
        ]
        user_defined = [
            (
                self._connection_from_stored(stored),
                self._stored_connection_status(stored, stored_statuses.get(stored.connection_id)),
            )
            for stored in await self._store.list_connections(self.domain)
        ]
        return await self._views([*read_only, *user_defined])

    @final
    async def connection_view(self, connection_id: str) -> ViewT:
        (view,) = await self._views(
            [
                (
                    await self.get_connection(connection_id),
                    await self.connection_status(connection_id),
                )
            ]
        )
        return view

    @final
    async def get_connection(self, connection_id: str) -> ConnectionT:
        read_only_credentials = self._read_only_credentials_for(connection_id)
        if read_only_credentials is not None:
            return read_only_credentials.connection
        return self._connection_from_stored(await self._stored_connection(connection_id))

    @final
    async def get_credentials(self, connection_id: str) -> ConnectionCredentials[ConnectionT]:
        read_only_credentials = self._read_only_credentials_for(connection_id)
        if read_only_credentials is not None:
            return read_only_credentials
        stored = await self._stored_connection(connection_id)
        return ConnectionCredentials(
            connection=self._connection_from_stored(stored),
            secret_values={
                field_name: SecretStr(secret_value)
                for field_name, secret_value in self._decrypted_secrets(stored).items()
            },
        )

    @final
    async def connection_status(self, connection_id: str) -> ConnectionStatus:
        read_only_credentials = self._read_only_credentials_for(connection_id)
        if read_only_credentials is not None:
            return self._read_only_status(
                connection_id, await self._store.get_status(connection_id)
            )
        stored = await self._stored_connection(connection_id)
        return self._stored_connection_status(stored, await self._store.get_status(connection_id))

    @final
    async def revision_of(self, connection_id: str) -> str:
        return (await self.get_connection(connection_id)).revision

    @final
    async def create_connection(self, draft: ConnectionDraft) -> ViewT:
        spec = self._type_spec(draft.connection_type)
        enabled_capabilities = self._validated_draft(draft, spec)
        settings = validated_setting_values(spec, draft.connection_type, draft.settings)
        secrets = validated_secret_values(
            spec, draft.connection_type, _plain_secrets(draft.secrets)
        )
        ensure_required_fields(spec, draft.connection_type, settings, set(secrets))
        return await self._inserted_connection(
            draft.connection_type,
            display_name=draft.display_name,
            enabled_capabilities=enabled_capabilities,
            settings=settings,
            secrets=secrets,
            secret_hints=self._secret_hints(spec, secrets),
        )

    @final
    async def create_signed_in_connection(
        self,
        connection_type: str,
        *,
        display_name: str,
        enabled_capabilities: tuple[str, ...],
        secrets: dict[str, str],
        secret_hints: dict[str, str],
    ) -> ViewT:
        """Saves a session that the provider issued, which no form field holds."""
        return await self._inserted_connection(
            connection_type,
            display_name=display_name,
            enabled_capabilities=enabled_capabilities,
            settings={},
            secrets=secrets,
            secret_hints=secret_hints,
        )

    @final
    async def draft_credentials(
        self, draft: ConnectionDraft, *, edited_connection_id: str | None
    ) -> ConnectionCredentials[ConnectionT]:
        spec = self._type_spec(draft.connection_type)
        enabled_capabilities = self._validated_draft(draft, spec)
        settings = validated_setting_values(spec, draft.connection_type, draft.settings)
        secrets = validated_secret_values(
            spec, draft.connection_type, _plain_secrets(draft.secrets)
        )
        if edited_connection_id is not None:
            if is_read_only_connection_id(edited_connection_id):
                raise ReadOnlyConnectionError(connection_id=edited_connection_id)
            stored = await self._stored_connection(edited_connection_id)
            if _keeps_endpoint(spec, stored, draft.connection_type, settings):
                secrets = {**self._decrypted_secrets(stored), **secrets}
        ensure_required_fields(spec, draft.connection_type, settings, set(secrets))
        checked_at = datetime.now(UTC)
        connection = self._connection_from_stored(
            StoredConnection(
                connection_id=edited_connection_id or DRAFT_CONNECTION_ID,
                connection_domain=self.domain,
                connection_type=draft.connection_type,
                display_name=draft.display_name.strip(),
                enabled_capabilities=enabled_capabilities,
                settings=settings,
                secret_hints={},
                created_at=checked_at,
                updated_at=checked_at,
            )
        )
        return ConnectionCredentials(
            connection=connection,
            secret_values={
                field_name: SecretStr(secret_value) for field_name, secret_value in secrets.items()
            },
        )

    @final
    async def update_connection(self, connection_id: str, patch: ConnectionPatch) -> ViewT:
        async with self._write_lock:
            return await self._updated_connection(connection_id, patch)

    @final
    async def replace_secrets(self, connection_id: str, secrets: dict[str, str]) -> None:
        """Keeps the revision, so resolved keys and cached models stay valid."""
        async with self._write_lock:
            stored = await self._stored_connection(connection_id)
            encrypted_secrets = self._encrypted(stored.connection_id, secrets)
            if encrypted_secrets is not None:
                await self._store.replace_encrypted_secrets(connection_id, encrypted_secrets)

    @final
    async def _updated_connection(self, connection_id: str, patch: ConnectionPatch) -> ViewT:
        if is_read_only_connection_id(connection_id):
            raise ReadOnlyConnectionError(connection_id=connection_id)
        stored = await self._stored_connection(connection_id)
        spec = self._type_spec(stored.connection_type)
        enabled_capabilities = (
            self._validated_capabilities(patch.enabled_capabilities, spec)
            if patch.enabled_capabilities is not None
            else stored.enabled_capabilities
        )
        settings = (
            validated_setting_values(spec, stored.connection_type, patch.settings)
            if patch.settings is not None
            else stored.settings
        )
        stored_secrets = self._merged_secrets(spec, stored, patch.secrets)
        ensure_required_fields(
            spec, stored.connection_type, settings, set(stored_secrets.secret_hints)
        )
        await self._store.update_connection(
            stored.model_copy(
                update={
                    "display_name": (patch.display_name or stored.display_name).strip(),
                    "enabled_capabilities": enabled_capabilities,
                    "settings": settings,
                    "secret_hints": stored_secrets.secret_hints,
                    "encrypted_secrets": stored_secrets.encrypted_secrets,
                    "updated_at": datetime.now(UTC),
                }
            )
        )
        if patch.changes_credentials_or_capabilities:
            await self._store.save_status(self.domain, connection_id, UNVERIFIED_STATUS)
        await self._notify_changed(connection_id)
        logger.info("connection_updated", domain=self.domain.value, connection_id=connection_id)
        return await self.connection_view(connection_id)

    @final
    async def delete_connection(self, connection_id: str) -> None:
        if is_read_only_connection_id(connection_id):
            raise ReadOnlyConnectionError(connection_id=connection_id)
        await self._ensure_deletable(await self.get_connection(connection_id))
        for listener in self._delete_listeners:
            await listener(connection_id)
        await self._store.delete_connection(self.domain, connection_id)
        await self._notify_changed(connection_id)
        logger.info("connection_deleted", domain=self.domain.value, connection_id=connection_id)

    @final
    async def save_status(self, connection_id: str, status: ConnectionStatus) -> None:
        await self._store.save_status(self.domain, connection_id, status)

    @final
    async def rotate_secrets(self) -> SecretRotationReport:
        if self._cipher is None:
            return SecretRotationReport()
        rotated_connection_ids: list[str] = []
        failed_connection_ids: list[str] = []
        for stored in await self._store.list_connections(self.domain):
            if stored.encrypted_secrets is None:
                continue
            try:
                rotated_token = self._cipher.rotate(stored.encrypted_secrets)
            except SecretDecryptionError:
                failed_connection_ids.append(stored.connection_id)
                continue
            await self._store.replace_encrypted_secrets(stored.connection_id, rotated_token)
            rotated_connection_ids.append(stored.connection_id)
        return SecretRotationReport(
            rotated_connection_ids=tuple(rotated_connection_ids),
            failed_connection_ids=tuple(failed_connection_ids),
        )

    def _read_only_status(
        self, connection_id: str, stored_status: ConnectionStatus | None
    ) -> ConnectionStatus:
        return stored_status or UNVERIFIED_STATUS

    async def _after_create(self, connection_id: str, spec: TypeSpecT) -> None:
        return None

    async def _ensure_deletable(self, connection: ConnectionT) -> None:
        return None

    def _validated_draft(self, draft: ConnectionDraft, spec: TypeSpecT) -> tuple[str, ...]:
        return self._validated_capabilities(draft.enabled_capabilities, spec)

    def _validated_capabilities(
        self, enabled_capabilities: tuple[str, ...], spec: TypeSpecT
    ) -> tuple[str, ...]:
        return enabled_capabilities

    @abstractmethod
    def _type_spec(self, connection_type: str) -> TypeSpecT: ...

    @abstractmethod
    def _connection_from_stored(self, stored: StoredConnection) -> ConnectionT: ...

    @abstractmethod
    def _connection_from_discovered(self, discovered: DiscoveredConnection) -> ConnectionT: ...

    @abstractmethod
    async def _views(
        self, connections: Sequence[ConnectionWithStatus[ConnectionT]]
    ) -> tuple[ViewT, ...]: ...

    @final
    async def _inserted_connection(
        self,
        connection_type: str,
        *,
        display_name: str,
        enabled_capabilities: tuple[str, ...],
        settings: dict[str, str],
        secrets: dict[str, str],
        secret_hints: dict[str, str],
    ) -> ViewT:
        created_at = datetime.now(UTC)
        connection_id = f"{USER_CONNECTION_PREFIX}{uuid4().hex}"
        await self._store.insert_connection(
            StoredConnection(
                connection_id=connection_id,
                connection_domain=self.domain,
                connection_type=connection_type,
                display_name=display_name.strip(),
                enabled_capabilities=enabled_capabilities,
                settings=settings,
                secret_hints=secret_hints,
                encrypted_secrets=self._encrypted(connection_id, secrets),
                created_at=created_at,
                updated_at=created_at,
            )
        )
        await self._after_create(connection_id, self._type_spec(connection_type))
        logger.info(
            "connection_created",
            domain=self.domain.value,
            connection_id=connection_id,
            connection_type=connection_type,
        )
        return await self.connection_view(connection_id)

    @final
    def _read_only_credentials_for(
        self, connection_id: str
    ) -> ConnectionCredentials[ConnectionT] | None:
        read_only_credentials = self._read_only_credentials.get(connection_id)
        if read_only_credentials is None and is_read_only_connection_id(connection_id):
            raise UnknownConnectionError(connection_id=connection_id, domain=self.domain)
        return read_only_credentials

    @final
    async def _stored_connection(self, connection_id: str) -> StoredConnection:
        if not connection_id.startswith(USER_CONNECTION_PREFIX):
            raise UnknownConnectionError(connection_id=connection_id, domain=self.domain)
        return await self._store.get_connection(self.domain, connection_id)

    @final
    def _stored_connection_status(
        self, stored: StoredConnection, stored_status: ConnectionStatus | None
    ) -> ConnectionStatus:
        is_locked = stored.encrypted_secrets is not None and not self._can_decrypt(stored)
        if is_locked:
            return LOCKED_STATUS
        return stored_status or UNVERIFIED_STATUS

    @final
    def _can_decrypt(self, stored: StoredConnection) -> bool:
        if self._cipher is None or stored.encrypted_secrets is None:
            return False
        try:
            self._cipher.decrypt(stored.connection_id, stored.encrypted_secrets)
        except SecretDecryptionError:
            return False
        return True

    @final
    def _secret_hints(self, spec: TypeSpecT, secrets: Mapping[str, str]) -> dict[str, str]:
        return {
            field_name: secret_hint(field_spec.kind, secret_value)
            for field_name, secret_value in secrets.items()
            if (field_spec := spec.credential_field(field_name)) is not None
        }

    @final
    def _encrypted(self, connection_id: str, secrets: dict[str, str]) -> bytes | None:
        if not secrets:
            return None
        if self._cipher is None:
            raise SecretsStorageUnavailableError(SECRETS_DISABLED_DETAIL)
        return self._cipher.encrypt(connection_id, secrets)

    @final
    def _decrypted_secrets(self, stored: StoredConnection) -> dict[str, str]:
        if stored.encrypted_secrets is None:
            return {}
        if self._cipher is None:
            raise SecretsStorageUnavailableError(
                f"connection {stored.connection_id} is locked; set PROVIDER_SECRETS_MASTER_KEYS"
            )
        return self._cipher.decrypt(stored.connection_id, stored.encrypted_secrets)

    @final
    def _merged_secrets(
        self,
        spec: TypeSpecT,
        stored: StoredConnection,
        secret_changes: Mapping[str, SecretStr | None] | None,
    ) -> StoredSecrets:
        if not secret_changes:
            return StoredSecrets(
                secret_hints=stored.secret_hints, encrypted_secrets=stored.encrypted_secrets
            )
        replaced_secrets = validated_secret_values(
            spec,
            stored.connection_type,
            {
                field_name: secret.get_secret_value()
                for field_name, secret in secret_changes.items()
                if secret is not None
            },
        )
        cleared_fields = {
            field_name for field_name, secret in secret_changes.items() if secret is None
        }
        ensure_clearable(spec, stored.connection_type, cleared_fields)
        overwritten_fields = set(replaced_secrets) | cleared_fields
        merged_secrets = {**self._kept_secrets(stored, overwritten_fields), **replaced_secrets}
        return StoredSecrets(
            secret_hints=self._secret_hints(spec, merged_secrets),
            encrypted_secrets=self._encrypted(stored.connection_id, merged_secrets),
        )

    @final
    def _kept_secrets(
        self, stored: StoredConnection, overwritten_fields: set[str]
    ) -> dict[str, str]:
        replaces_every_stored_secret = set(stored.secret_hints) <= overwritten_fields
        if replaces_every_stored_secret:
            return {}
        return {
            field_name: secret_value
            for field_name, secret_value in self._decrypted_secrets(stored).items()
            if field_name not in overwritten_fields
        }

    @final
    async def _notify_changed(self, connection_id: str) -> None:
        for listener in self._change_listeners:
            await listener(connection_id)
