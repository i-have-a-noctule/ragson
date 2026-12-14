import asyncio
from datetime import UTC, datetime
from time import perf_counter

from ragson_sdk.core.latency import LATENCY_DECIMAL_PLACES, elapsed_milliseconds_since
from ragson_sdk.core.redaction import redact_secrets
from ragson_server.application.connections.client_leases import close_quietly
from ragson_server.application.infrastructure.errors import (
    InfrastructureUnavailableError,
    UnsupportedInfrastructureVersionError,
)
from ragson_server.application.infrastructure.factory import InfrastructureFactory
from ragson_server.application.infrastructure.service import InfrastructureConnectionService
from ragson_server.infrastructure.catalogs.schemas import InfrastructureCredentials
from ragson_server.infrastructure.connections.errors import (
    ConnectionManagementError,
    InvalidConnectionConfigurationError,
)
from ragson_server.infrastructure.connections.schemas import (
    ConnectionCheck,
    ConnectionState,
    ConnectionStatus,
)
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

UNREACHABLE_ERROR = "unreachable"
CONNECTION_TEST_CHECK_NAME = "connection_test"
PROBE_FAILURES = (InfrastructureUnavailableError, InvalidConnectionConfigurationError)


def _status(
    state: ConnectionState,
    credentials: InfrastructureCredentials,
    *,
    latency_ms: float | None = None,
    error: str | None = None,
) -> ConnectionStatus:
    return ConnectionStatus(
        state=state,
        checked_at=datetime.now(UTC),
        checks=(
            ConnectionCheck(
                check_name=credentials.connection.kind.value,
                succeeded=state is ConnectionState.OK,
                latency_ms=latency_ms,
                error=error,
            ),
        ),
    )


async def probe_infrastructure_connection(
    credentials: InfrastructureCredentials, factory: InfrastructureFactory
) -> ConnectionStatus:
    probe_started_at = perf_counter()
    try:
        client = await factory.build_client(credentials)
    except UnsupportedInfrastructureVersionError as error:
        return _status(ConnectionState.UNSUPPORTED, credentials, error=str(error))
    except PROBE_FAILURES as error:
        return _status(
            ConnectionState.FAILING,
            credentials,
            error=redact_secrets(str(error), credentials.plain_secret_values),
        )
    try:
        client_is_reachable = await client.is_reachable()
    finally:
        await close_quietly(client)
    if not client_is_reachable:
        return _status(ConnectionState.FAILING, credentials, error=UNREACHABLE_ERROR)
    return _status(
        ConnectionState.OK,
        credentials,
        latency_ms=round(elapsed_milliseconds_since(probe_started_at), LATENCY_DECIMAL_PLACES),
    )


async def run_infrastructure_connection_test(
    connection_id: str,
    *,
    connections: InfrastructureConnectionService,
    factory: InfrastructureFactory,
) -> ConnectionStatus:
    status = await probe_infrastructure_connection(
        await connections.get_credentials(connection_id), factory
    )
    await connections.save_status(connection_id, status)
    logger.info(
        "infrastructure_connection_tested", connection_id=connection_id, state=status.state.value
    )
    return status


async def run_and_store_infrastructure_connection_test(
    connection_id: str,
    *,
    connections: InfrastructureConnectionService,
    factory: InfrastructureFactory,
) -> None:
    try:
        await run_infrastructure_connection_test(
            connection_id, connections=connections, factory=factory
        )
    except ConnectionManagementError as error:
        logger.exception("infrastructure_connection_test_failed", connection_id=connection_id)
        await connections.save_status(
            connection_id,
            ConnectionStatus(
                state=ConnectionState.FAILING,
                checked_at=datetime.now(UTC),
                checks=(
                    ConnectionCheck(
                        check_name=CONNECTION_TEST_CHECK_NAME,
                        succeeded=False,
                        error=str(error),
                    ),
                ),
            ),
        )


async def probe_read_only_infrastructure_connections(
    *,
    connections: InfrastructureConnectionService,
    factory: InfrastructureFactory,
    stop_requested: asyncio.Event,
) -> int:
    tested_connection_ids = [
        view.connection_id for view in await connections.list_connections() if not view.editable
    ]
    tested_count = 0
    for connection_id in tested_connection_ids:
        if stop_requested.is_set():
            break
        await run_and_store_infrastructure_connection_test(
            connection_id, connections=connections, factory=factory
        )
        tested_count += 1
    return tested_count
