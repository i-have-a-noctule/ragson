from typing import Annotated, Literal

from fastmcp import Context, FastMCP
from pydantic import Field

from ragson_agent.mcp.annotations import CHANGES, CREATES, DESTRUCTIVE, READ_ONLY
from ragson_agent.mcp.connection_commands import (
    cli_command_for,
    optional_secret_names,
    required_secret_names,
)
from ragson_agent.mcp.errors import UnknownConnectionTypeError
from ragson_agent.mcp.payloads import items_of, segment
from ragson_agent.mcp.schemas.common import ApiPayload
from ragson_agent.mcp.schemas.connections import (
    ConnectionPreparation,
    ConnectionView,
    InfrastructureChangeView,
    InfrastructureConnectionListing,
    InfrastructureConnectionRow,
    InfrastructureTypeCatalog,
    InfrastructureTypeView,
    StoreDefaultsChange,
)
from ragson_agent.mcp.services import AgentServices, services_of
from ragson_agent.mcp.tool_errors import api_errors_to_tool_errors

InfrastructureKind = Literal["vector_store", "database", "graph_store", "lexical_store"]
ConnectionId = Annotated[str, Field(min_length=1, description="A connection id.")]
AFTER_THE_USER = "When the user says the command finished, call list_infrastructure_connections."


async def list_infrastructure_types(ctx: Context) -> ApiPayload:
    """List the stores Ragson can use: vector stores, databases, graph and lexical stores."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        catalog = await services.api.get("/infrastructure/types")
    return ApiPayload(result=catalog)


async def list_infrastructure_connections(ctx: Context) -> InfrastructureConnectionListing:
    """List the store connections, their state and which one each kind uses."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        rows = await services.api.get("/infrastructure/connections")
    connections = [InfrastructureConnectionRow.model_validate(row) for row in items_of(rows)]
    return InfrastructureConnectionListing(
        connections=connections,
        urls={
            row.connection_id: services.urls.infrastructure_connection(row.connection_id)
            for row in connections
        },
    )


async def prepare_infrastructure_connection(
    infrastructure_type: Annotated[
        str, Field(min_length=1, description="From list_infrastructure_types.")
    ],
    display_name: Annotated[str, Field(min_length=1)],
    ctx: Context,
    settings: dict[str, str] | None = None,
) -> ConnectionPreparation:
    """Connect a store (for example a Qdrant server).

    If the store needs a secret (an API key or a password), this tool does not take it. It
    returns a command for the user to run in a terminal, which asks for it with a hidden prompt.
    """
    services = services_of(ctx)
    store_type = await _infrastructure_type(services, infrastructure_type)
    secret_names = required_secret_names(store_type.credential_fields)
    command = cli_command_for(
        "infrastructure",
        infrastructure_type,
        display_name=display_name,
        capabilities=[],
        settings=settings or {},
        web_url=services.settings.web_url,
    )
    if secret_names:
        return ConnectionPreparation(
            outcome="needs_the_user",
            command=command,
            ui_url=services.urls.new_infrastructure_connection(kind=store_type.kind),
            reason=(
                f"{store_type.display_name} needs {', '.join(secret_names)}. "
                "The user enters it, not the agent."
            ),
            next_step=AFTER_THE_USER,
        )
    with api_errors_to_tool_errors():
        created = await services.api.post(
            "/infrastructure/connections",
            json={
                "infrastructure_type": infrastructure_type,
                "display_name": display_name,
                "settings": settings or {},
                "secrets": {},
            },
        )
    connection = ConnectionView.model_validate(created)
    optional_secrets = optional_secret_names(store_type.credential_fields)
    return ConnectionPreparation(
        outcome="created",
        connection=created,
        command=command if optional_secrets else None,
        ui_url=services.urls.infrastructure_connection(connection.connection_id),
        reason=f"{store_type.display_name} needs no secret.",
        next_step="Call test_infrastructure_connection, then set_store_defaults to use it.",
    )


async def update_infrastructure_connection(
    connection_id: ConnectionId,
    ctx: Context,
    display_name: str | None = None,
    settings: dict[str, str] | None = None,
) -> ApiPayload:
    """Change the name or settings of a store connection. Secrets change only with the
    `ragson infrastructure update` command, which the user runs."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        updated = await services.api.patch(
            f"/infrastructure/connections/{segment(connection_id)}",
            json={"display_name": display_name, "settings": settings},
        )
    return ApiPayload(result=updated, ui_url=services.urls.infrastructure_connection(connection_id))


async def test_infrastructure_connection(connection_id: ConnectionId, ctx: Context) -> ApiPayload:
    """Test a store connection: reachable, and a supported server version."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        status = await services.api.post(
            f"/infrastructure/connections/{segment(connection_id)}/test"
        )
    return ApiPayload(result=status, ui_url=services.urls.infrastructure_connection(connection_id))


async def get_store_defaults(ctx: Context) -> ApiPayload:
    """Read the store each kind uses now (vector_store, database, graph_store, lexical_store)."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        defaults = await services.api.get("/infrastructure/defaults")
    return ApiPayload(result=defaults)


async def set_store_defaults(
    active: Annotated[
        dict[InfrastructureKind, str | None],
        Field(description="Kind to connection id; null goes back to the built-in store."),
    ],
    ctx: Context,
    *,
    copy_database_data: bool = False,
) -> StoreDefaultsChange:
    """Switch the store a kind uses. A vector or lexical store switch re-indexes every knowledge
    base (provider cost and time); a database switch can copy the data. Confirm with the user."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        change = InfrastructureChangeView.model_validate(
            await services.api.put(
                "/infrastructure/defaults",
                json={"active": dict(active), "copy_database_data": copy_database_data},
            )
        )
    return StoreDefaultsChange(
        defaults=change.defaults,
        reindex_started=change.reindex_started,
        database_copy_started=change.database_copy_started,
        store_chooser_urls={kind: services.urls.store_chooser(kind) for kind in active},
        next_step=(
            "Call get_database_copy until it succeeds." if change.database_copy_started else "Done."
        ),
    )


async def get_database_copy(ctx: Context) -> ApiPayload:
    """Read the state of the last database copy after a database switch."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        copy = await services.api.get("/infrastructure/database-copy")
    return ApiPayload(result=copy)


async def delete_infrastructure_connections(
    connection_ids: Annotated[list[str], Field(min_length=1)], ctx: Context
) -> ApiPayload:
    """Delete store connections. This cannot be undone: confirm with the user."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        outcome = await services.api.post(
            "/infrastructure/connections/batch-delete", json={"connection_ids": connection_ids}
        )
    return ApiPayload(result=outcome)


async def _infrastructure_type(
    services: AgentServices, infrastructure_type: str
) -> InfrastructureTypeView:
    with api_errors_to_tool_errors():
        catalog = InfrastructureTypeCatalog.model_validate(
            await services.api.get("/infrastructure/types")
        )
    known = {entry.infrastructure_type: entry for entry in catalog.types}
    if infrastructure_type not in known:
        with api_errors_to_tool_errors():
            raise UnknownConnectionTypeError(
                connection_type=infrastructure_type, known_types=sorted(known)
            )
    return known[infrastructure_type]


def register_infrastructure_tools(mcp: FastMCP) -> None:
    mcp.tool(list_infrastructure_types, annotations=READ_ONLY)
    mcp.tool(list_infrastructure_connections, annotations=READ_ONLY)
    mcp.tool(prepare_infrastructure_connection, annotations=CREATES)
    mcp.tool(update_infrastructure_connection, annotations=CHANGES)
    mcp.tool(test_infrastructure_connection, annotations=CHANGES)
    mcp.tool(get_store_defaults, annotations=READ_ONLY)
    mcp.tool(set_store_defaults, annotations=CHANGES)
    mcp.tool(get_database_copy, annotations=READ_ONLY)
    mcp.tool(delete_infrastructure_connections, annotations=DESTRUCTIVE)
