import asyncio
from collections.abc import Callable
from functools import partial
from pathlib import Path
from typing import TypeVar, assert_never

from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.errors import ManagedClientOperationError
from ragson_sdk.core.managed_client import ManagedClient
from ragson_sdk.core.redaction import redact_secrets
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_server.application.connections.client_cache import ClientCache
from ragson_server.application.connections.client_leases import (
    ClientLeases,
    LeasedClient,
    close_quietly,
)
from ragson_server.application.connections.schemas import ConnectionKey
from ragson_server.application.infrastructure.errors import (
    InfrastructureKindMismatchError,
    InfrastructureUnavailableError,
    UnsupportedInfrastructureVersionError,
)
from ragson_server.application.infrastructure.service import InfrastructureConnectionService
from ragson_server.infrastructure.app_database.base import AppDatabase
from ragson_server.infrastructure.catalogs.infrastructure_catalog import infrastructure_type_spec
from ragson_server.infrastructure.catalogs.schemas import (
    InfrastructureCredentials,
    InfrastructureKind,
    InfrastructureType,
)
from ragson_server.infrastructure.connections.credentials import (
    AWS_ACCESS_KEY_ID_FIELD,
    AWS_PROFILE_SETTING,
)
from ragson_server.infrastructure.connections.embedded_folders import (
    EMBEDDED_FOLDER_FIELD,
    embedded_store_path,
)
from ragson_server.infrastructure.connections.errors import (
    InvalidConnectionConfigurationError,
    UnknownConnectionError,
)
from ragson_server.infrastructure.connections.versions import is_older_than, parse_version
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

MAXIMUM_CACHED_CLIENTS_PER_KIND = 16
DEFAULT_CHROMA_PORT = 8010
DEFAULT_WEAVIATE_GRPC_PORT = 50051
DEFAULT_PINECONE_CLOUD = "aws"
DEFAULT_PINECONE_REGION = "us-east-1"
DEFAULT_PINECONE_INDEX_PREFIX = "rag"
DEFAULT_NEO4J_USER = "neo4j"
ClientT = TypeVar("ClientT", bound=ManagedClient)
ClientBuilder = Callable[[InfrastructureCredentials, TracingRuntime | None], ClientT]
UNUSABLE_CONNECTION_ERRORS = (
    InvalidConnectionConfigurationError,
    UnknownConnectionError,
    UnsupportedInfrastructureVersionError,
    InfrastructureKindMismatchError,
)


def _required_value(credentials: InfrastructureCredentials, field_name: str) -> str:
    field_value = credentials.value(field_name)
    if not field_value:
        raise InvalidConnectionConfigurationError(
            f"{credentials.connection.connection_id} has no {field_name}"
        )
    return field_value


def _port_value(credentials: InfrastructureCredentials, field_name: str, default: int) -> int:
    configured_port = credentials.value(field_name)
    if not configured_port:
        return default
    if not configured_port.isdigit():
        raise InvalidConnectionConfigurationError(
            f"{credentials.connection.connection_id} has a non-numeric {field_name}"
        )
    return int(configured_port)


def _embedded_store_path(credentials: InfrastructureCredentials) -> Path:
    return embedded_store_path(
        credentials.connection.infrastructure_type.value,
        _required_value(credentials, EMBEDDED_FOLDER_FIELD),
    )


def _unsupported_kind(
    credentials: InfrastructureCredentials, kind: InfrastructureKind
) -> InvalidConnectionConfigurationError:
    return InvalidConnectionConfigurationError(
        f"{credentials.connection.infrastructure_type} is not a {kind.value} connection"
    )


def _build_s3_vectors_store(
    credentials: InfrastructureCredentials, tracing: TracingRuntime | None
) -> VectorStore:
    from ragson_sdk.integrations.s3_vectors.vector_store import (  # noqa: PLC0415
        S3VectorsVectorStore,
    )

    access_key_id = credentials.value(AWS_ACCESS_KEY_ID_FIELD)
    profile_name = credentials.value(AWS_PROFILE_SETTING)
    if not access_key_id and not profile_name:
        raise InvalidConnectionConfigurationError(
            f"{credentials.connection.connection_id} has no access key and no AWS profile"
        )
    return S3VectorsVectorStore(
        bucket=_required_value(credentials, "bucket"),
        region_name=_required_value(credentials, "aws_region_name"),
        access_key_id=access_key_id,
        secret_access_key=credentials.value("aws_secret_access_key"),
        session_token=credentials.value("aws_session_token"),
        profile_name=None if access_key_id else profile_name,
        tracing=tracing,
    )


def _build_vector_store(
    credentials: InfrastructureCredentials, tracing: TracingRuntime | None
) -> VectorStore:
    match credentials.connection.infrastructure_type:
        case InfrastructureType.CHROMA:
            from ragson_sdk.integrations.chroma.vector_store import (  # noqa: PLC0415
                ChromaVectorStore,
            )

            return ChromaVectorStore(
                host=_required_value(credentials, "host"),
                port=_port_value(credentials, "port", DEFAULT_CHROMA_PORT),
                tracing=tracing,
            )
        case InfrastructureType.QDRANT:
            from ragson_sdk.integrations.qdrant.vector_store import (  # noqa: PLC0415
                QdrantVectorStore,
            )

            return QdrantVectorStore(
                url=_required_value(credentials, "url"),
                api_key=credentials.value("api_key"),
                tracing=tracing,
            )
        case InfrastructureType.PGVECTOR:
            from ragson_sdk.integrations.pgvector.vector_store import (  # noqa: PLC0415
                PgvectorVectorStore,
            )

            return PgvectorVectorStore(
                database_url=_required_value(credentials, "database_url"), tracing=tracing
            )
        case InfrastructureType.WEAVIATE:
            from ragson_sdk.integrations.weaviate.vector_store import (  # noqa: PLC0415
                WeaviateVectorStore,
            )

            return WeaviateVectorStore(
                url=_required_value(credentials, "url"),
                grpc_port=_port_value(credentials, "grpc_port", DEFAULT_WEAVIATE_GRPC_PORT),
                api_key=credentials.value("api_key"),
                tracing=tracing,
            )
        case InfrastructureType.PINECONE:
            from ragson_sdk.integrations.pinecone.vector_store import (  # noqa: PLC0415
                PineconeVectorStore,
            )

            return PineconeVectorStore(
                api_key=_required_value(credentials, "api_key"),
                cloud=credentials.value("cloud") or DEFAULT_PINECONE_CLOUD,
                region=credentials.value("region") or DEFAULT_PINECONE_REGION,
                index_prefix=credentials.value("index_prefix") or DEFAULT_PINECONE_INDEX_PREFIX,
                tracing=tracing,
            )
        case InfrastructureType.ELASTICSEARCH:
            from ragson_sdk.integrations.elasticsearch.vector_store import (  # noqa: PLC0415
                ElasticsearchVectorStore,
            )

            return ElasticsearchVectorStore(
                url=_required_value(credentials, "url"),
                api_key=credentials.value("api_key"),
                user=credentials.value("user"),
                password=credentials.value("password"),
                tracing=tracing,
            )
        case InfrastructureType.OPENSEARCH:
            from ragson_sdk.integrations.opensearch.vector_store import (  # noqa: PLC0415
                OpenSearchVectorStore,
            )

            return OpenSearchVectorStore(
                url=_required_value(credentials, "url"),
                user=credentials.value("user"),
                password=credentials.value("password"),
                tracing=tracing,
            )
        case InfrastructureType.MILVUS:
            from ragson_sdk.integrations.milvus.vector_store import (  # noqa: PLC0415
                MilvusVectorStore,
            )

            return MilvusVectorStore(
                url=_required_value(credentials, "url"),
                token=credentials.value("token"),
                tracing=tracing,
            )
        case InfrastructureType.LANCEDB:
            from ragson_sdk.integrations.lancedb.vector_store import (  # noqa: PLC0415
                LanceDbVectorStore,
            )

            return LanceDbVectorStore(directory=_embedded_store_path(credentials), tracing=tracing)
        case InfrastructureType.S3_VECTORS:
            return _build_s3_vectors_store(credentials, tracing)
        case _:
            raise _unsupported_kind(credentials, InfrastructureKind.VECTOR_STORE)


def _build_app_database(
    credentials: InfrastructureCredentials, tracing: TracingRuntime | None
) -> AppDatabase:
    match credentials.connection.infrastructure_type:
        case InfrastructureType.SQLITE:
            from ragson_server.infrastructure.app_database.sql.app_database import (  # noqa: PLC0415
                SqlAppDatabase,
            )

            return SqlAppDatabase.for_sqlite(
                database_path=Path(_required_value(credentials, "path")), tracing=tracing
            )
        case InfrastructureType.POSTGRES:
            from ragson_server.infrastructure.app_database.sql.app_database import (  # noqa: PLC0415
                SqlAppDatabase,
            )

            return SqlAppDatabase.for_postgres(
                database_url=_required_value(credentials, "database_url"), tracing=tracing
            )
        case _:
            raise _unsupported_kind(credentials, InfrastructureKind.DATABASE)


def _build_graph_store(
    credentials: InfrastructureCredentials, tracing: TracingRuntime | None
) -> GraphStore:
    match credentials.connection.infrastructure_type:
        case InfrastructureType.NEO4J:
            from ragson_sdk.integrations.neo4j.graph_store import Neo4jGraphStore  # noqa: PLC0415

            return Neo4jGraphStore(
                uri=_required_value(credentials, "uri"),
                user=credentials.value("user") or DEFAULT_NEO4J_USER,
                password=_required_value(credentials, "password"),
                database=credentials.value("database"),
                tracing=tracing,
            )
        case InfrastructureType.MEMGRAPH:
            from ragson_sdk.integrations.memgraph.graph_store import (  # noqa: PLC0415
                MemgraphGraphStore,
            )

            return MemgraphGraphStore(
                uri=_required_value(credentials, "uri"),
                user=credentials.value("user") or "",
                password=credentials.value("password") or "",
                tracing=tracing,
            )
        case InfrastructureType.FALKORDB:
            from ragson_sdk.integrations.falkordb.graph_store import (  # noqa: PLC0415
                FalkorDbGraphStore,
            )

            return FalkorDbGraphStore(
                uri=_required_value(credentials, "uri"),
                user=credentials.value("user"),
                password=credentials.value("password"),
                tracing=tracing,
            )
        case InfrastructureType.LADYBUG:
            from ragson_sdk.integrations.ladybug.graph_store import (  # noqa: PLC0415
                LadybugGraphStore,
            )

            return LadybugGraphStore(directory=_embedded_store_path(credentials), tracing=tracing)
        case _:
            raise _unsupported_kind(credentials, InfrastructureKind.GRAPH_STORE)


def _build_lexical_store(
    credentials: InfrastructureCredentials, tracing: TracingRuntime | None
) -> LexicalStore:
    match credentials.connection.infrastructure_type:
        case InfrastructureType.SQLITE_FTS5:
            from ragson_sdk.integrations.sqlite_fts5.lexical_store import (  # noqa: PLC0415
                SqliteFts5LexicalStore,
            )

            return SqliteFts5LexicalStore(
                database_path=Path(_required_value(credentials, "path")), tracing=tracing
            )
        case InfrastructureType.ELASTICSEARCH_BM25:
            from ragson_sdk.integrations.elasticsearch.lexical_store import (  # noqa: PLC0415
                ElasticsearchLexicalStore,
            )

            return ElasticsearchLexicalStore(
                url=_required_value(credentials, "url"),
                api_key=credentials.value("api_key"),
                user=credentials.value("user"),
                password=credentials.value("password"),
                tracing=tracing,
            )
        case InfrastructureType.OPENSEARCH_BM25:
            from ragson_sdk.integrations.opensearch.lexical_store import (  # noqa: PLC0415
                OpenSearchLexicalStore,
            )

            return OpenSearchLexicalStore(
                url=_required_value(credentials, "url"),
                user=credentials.value("user"),
                password=credentials.value("password"),
                tracing=tracing,
            )
        case _:
            raise _unsupported_kind(credentials, InfrastructureKind.LEXICAL_STORE)


def _unavailable(
    credentials: InfrastructureCredentials, error: Exception
) -> InfrastructureUnavailableError:
    connection_id = credentials.connection.connection_id
    redacted_error = redact_secrets(str(error), credentials.plain_secret_values)
    logger.warning(
        "infrastructure_connection_failed", connection_id=connection_id, error=redacted_error
    )
    return InfrastructureUnavailableError(f"could not connect to {connection_id}: {redacted_error}")


async def ensure_supported_version(
    client: ManagedClient, credentials: InfrastructureCredentials
) -> None:
    spec = infrastructure_type_spec(credentials.connection.infrastructure_type)
    if spec.minimum_server_version is None:
        return
    reported_version = await client.server_version() or ""
    found_version = parse_version(reported_version)
    minimum_version = parse_version(spec.minimum_server_version)
    if found_version is None or minimum_version is None:
        logger.warning(
            "infrastructure_server_version_unknown",
            connection_id=credentials.connection.connection_id,
            reported_version=reported_version,
        )
        return
    if is_older_than(found_version, minimum_version):
        raise UnsupportedInfrastructureVersionError(
            server_product=spec.server_product,
            found_version=reported_version,
            minimum_version=spec.minimum_server_version,
        )


def _belongs_to_connection(connection_id: str, key: ConnectionKey) -> bool:
    return key.connection_id == connection_id


class InfrastructureFactory:
    def __init__(
        self, *, connections: InfrastructureConnectionService, tracing: TracingRuntime
    ) -> None:
        self._connections = connections
        self._tracing = tracing
        self._vector_stores: ClientCache[ConnectionKey, LeasedClient[VectorStore]] = ClientCache(
            maximum_entries=MAXIMUM_CACHED_CLIENTS_PER_KIND, on_evict=LeasedClient.retire
        )
        self._app_databases: ClientCache[ConnectionKey, LeasedClient[AppDatabase]] = ClientCache(
            maximum_entries=MAXIMUM_CACHED_CLIENTS_PER_KIND, on_evict=LeasedClient.retire
        )
        self._graph_stores: ClientCache[ConnectionKey, LeasedClient[GraphStore]] = ClientCache(
            maximum_entries=MAXIMUM_CACHED_CLIENTS_PER_KIND, on_evict=LeasedClient.retire
        )
        self._lexical_stores: ClientCache[ConnectionKey, LeasedClient[LexicalStore]] = ClientCache(
            maximum_entries=MAXIMUM_CACHED_CLIENTS_PER_KIND, on_evict=LeasedClient.retire
        )
        # Store clients create their catalog on connect with check-then-create, so two connects to
        # one store at once (a connection test beside a request) fail with "already exists".
        self._connect_locks: dict[str, asyncio.Lock] = {}
        connections.add_change_listener(self.evict_connection)

    async def vector_store(self, key: ConnectionKey, leases: ClientLeases) -> VectorStore:
        leased = await self._vector_stores.get_or_build(
            key,
            partial(
                self._resolved_client, key, InfrastructureKind.VECTOR_STORE, _build_vector_store
            ),
        )
        return leases.hold(leased)

    async def app_database(self, key: ConnectionKey, leases: ClientLeases) -> AppDatabase:
        leased = await self._app_databases.get_or_build(
            key,
            partial(self._resolved_client, key, InfrastructureKind.DATABASE, _build_app_database),
        )
        return leases.hold(leased)

    async def graph_store(
        self, key: ConnectionKey | None, leases: ClientLeases
    ) -> GraphStore | None:
        if key is None:
            return None
        leased = await self._graph_stores.get_or_build(
            key,
            partial(self._resolved_client, key, InfrastructureKind.GRAPH_STORE, _build_graph_store),
        )
        return leases.hold(leased)

    async def lexical_store(self, key: ConnectionKey, leases: ClientLeases) -> LexicalStore:
        leased = await self._lexical_stores.get_or_build(
            key,
            partial(
                self._resolved_client, key, InfrastructureKind.LEXICAL_STORE, _build_lexical_store
            ),
        )
        return leases.hold(leased)

    async def server_version_of(self, kind: InfrastructureKind, key: ConnectionKey) -> str | None:
        async with ClientLeases() as leases:
            try:
                client = await self._active_client(kind, key, leases)
            except InfrastructureUnavailableError:
                return None
            return await client.server_version() if client is not None else None

    async def _active_client(
        self, kind: InfrastructureKind, key: ConnectionKey, leases: ClientLeases
    ) -> ManagedClient | None:
        match kind:
            case InfrastructureKind.VECTOR_STORE:
                return await self.vector_store(key, leases)
            case InfrastructureKind.DATABASE:
                return await self.app_database(key, leases)
            case InfrastructureKind.GRAPH_STORE:
                return await self.graph_store(key, leases)
            case InfrastructureKind.LEXICAL_STORE:
                return await self.lexical_store(key, leases)
            case _:
                assert_never(kind)

    async def build_client(self, credentials: InfrastructureCredentials) -> ManagedClient:
        kind = credentials.connection.kind
        match kind:
            case InfrastructureKind.VECTOR_STORE:
                return await self._connected(credentials, _build_vector_store, tracing=None)
            case InfrastructureKind.DATABASE:
                return await self._connected(credentials, _build_app_database, tracing=None)
            case InfrastructureKind.GRAPH_STORE:
                return await self._connected(credentials, _build_graph_store, tracing=None)
            case InfrastructureKind.LEXICAL_STORE:
                return await self._connected(credentials, _build_lexical_store, tracing=None)
            case _:
                assert_never(kind)

    async def evict_connection(self, connection_id: str) -> None:
        should_evict = partial(_belongs_to_connection, connection_id)
        await self._vector_stores.evict(should_evict)
        await self._app_databases.evict(should_evict)
        await self._graph_stores.evict(should_evict)
        await self._lexical_stores.evict(should_evict)

    async def close_all(self) -> None:
        for leased in (
            *self._vector_stores.take_all(),
            *self._app_databases.take_all(),
            *self._graph_stores.take_all(),
            *self._lexical_stores.take_all(),
        ):
            await close_quietly(leased.client)

    async def _current_credentials(
        self, key: ConnectionKey, kind: InfrastructureKind
    ) -> InfrastructureCredentials:
        credentials = await self._connections.get_credentials(key.connection_id)
        if credentials.connection.revision != key.revision:
            raise UnknownConnectionError(
                connection_id=key.connection_id, domain=self._connections.domain
            )
        if credentials.connection.kind is not kind:
            raise InfrastructureKindMismatchError(connection_id=key.connection_id, kind=kind)
        return credentials

    async def _resolved_client(
        self,
        key: ConnectionKey,
        kind: InfrastructureKind,
        build: ClientBuilder[ClientT],
    ) -> LeasedClient[ClientT]:
        try:
            credentials = await self._current_credentials(key, kind)
            return LeasedClient(await self._connected(credentials, build, tracing=self._tracing))
        except UNUSABLE_CONNECTION_ERRORS as error:
            raise InfrastructureUnavailableError(
                f"{key.connection_id} cannot be used: {error}"
            ) from None

    async def _connected(
        self,
        credentials: InfrastructureCredentials,
        build: ClientBuilder[ClientT],
        *,
        tracing: TracingRuntime | None,
    ) -> ClientT:
        connect_lock = self._connect_locks.setdefault(
            credentials.connection.connection_id, asyncio.Lock()
        )
        try:
            async with connect_lock:
                # The first build of a kind imports its vendor SDK, which can take a second.
                client = await run_blocking(BlockingPool.FILES_AND_CPU, build, credentials, tracing)
                await client.connect()
        except ManagedClientOperationError as error:
            raise _unavailable(credentials, error) from None
        try:
            await ensure_supported_version(client, credentials)
        except BaseException:
            await close_quietly(client)
            raise
        logger.info(
            "infrastructure_client_built", connection_id=credentials.connection.connection_id
        )
        return client
