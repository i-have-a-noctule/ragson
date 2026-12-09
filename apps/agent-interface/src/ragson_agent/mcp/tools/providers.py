from typing import Annotated, Literal

from fastmcp import Context, FastMCP
from pydantic import Field, JsonValue

from ragson_agent.mcp.annotations import CHANGES, CREATES, DESTRUCTIVE, READ_ONLY
from ragson_agent.mcp.connection_commands import (
    cli_command_for,
    optional_secret_names,
    required_secret_names,
)
from ragson_agent.mcp.errors import UnknownConnectionTypeError
from ragson_agent.mcp.payloads import items_of, segment
from ragson_agent.mcp.schemas.common import ApiPayload, ProviderSelection
from ragson_agent.mcp.schemas.connections import (
    ConnectionPreparation,
    ConnectionView,
    ProviderConnectionListing,
    ProviderConnectionRow,
    ProviderTypeCatalog,
    ProviderTypeView,
)
from ragson_agent.mcp.services import AgentServices, services_of
from ragson_agent.mcp.tool_errors import api_errors_to_tool_errors

ProviderCapability = Literal["llm", "embedding", "decision", "rerank"]
ConnectionId = Annotated[str, Field(min_length=1, description="A connection id.")]
AFTER_THE_USER = "When the user says the command finished, call list_provider_connections."


async def list_provider_types(ctx: Context) -> ApiPayload:
    """List the model providers Ragson can connect to, with their capabilities and fields."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        catalog = await services.api.get("/providers/types")
    return ApiPayload(result=catalog, ui_url=services.urls.models())


async def list_provider_connections(ctx: Context) -> ProviderConnectionListing:
    """List the model provider connections, their state and the roles they are default for."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        rows = await services.api.get("/providers/connections")
    connections = [ProviderConnectionRow.model_validate(row) for row in items_of(rows)]
    return ProviderConnectionListing(
        connections=connections,
        urls={
            row.connection_id: services.urls.provider_connection(row.connection_id)
            for row in connections
        },
    )


async def prepare_provider_connection(
    provider_type: Annotated[str, Field(min_length=1, description="From list_provider_types.")],
    display_name: Annotated[str, Field(min_length=1)],
    capabilities: Annotated[list[ProviderCapability], Field(min_length=1)],
    ctx: Context,
    settings: dict[str, str] | None = None,
) -> ConnectionPreparation:
    """Connect a model provider.

    If the provider needs a secret (an API key), this tool does not take it. It returns a
    command: show it to the user and ask them to run it in a terminal. The command asks for
    the secret with a hidden prompt. A provider without a secret is connected at once.
    """
    services = services_of(ctx)
    provider = await _provider_type(services, provider_type)
    secret_names = required_secret_names(provider.credential_fields)
    command = cli_command_for(
        "providers",
        provider_type,
        display_name=display_name,
        capabilities=capabilities,
        settings=settings or {},
        web_url=services.settings.web_url,
    )
    if secret_names:
        return ConnectionPreparation(
            outcome="needs_the_user",
            command=command,
            ui_url=services.urls.new_provider_connection(provider_type=provider_type),
            reason=(
                f"{provider.display_name} needs {', '.join(secret_names)}. "
                "The user enters it, not the agent."
            ),
            next_step=AFTER_THE_USER,
        )
    with api_errors_to_tool_errors():
        created = await services.api.post(
            "/providers/connections",
            json={
                "provider_type": provider_type,
                "display_name": display_name,
                "enabled_capabilities": list(capabilities),
                "settings": settings or {},
                "secrets": {},
            },
        )
    connection = ConnectionView.model_validate(created)
    optional_secrets = optional_secret_names(provider.credential_fields)
    return ConnectionPreparation(
        outcome="created",
        connection=created,
        command=command if optional_secrets else None,
        ui_url=services.urls.provider_connection(connection.connection_id),
        reason=f"{provider.display_name} needs no secret.",
        next_step="Call test_provider_connection, then set_role_defaults to use it.",
    )


async def update_provider_connection(
    connection_id: ConnectionId,
    ctx: Context,
    display_name: str | None = None,
    capabilities: list[ProviderCapability] | None = None,
    settings: dict[str, str] | None = None,
) -> ApiPayload:
    """Change the name, capabilities or settings of a connection. Secrets change only with
    the `ragson providers update` command, which the user runs."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        updated = await services.api.patch(
            f"/providers/connections/{segment(connection_id)}",
            json={
                "display_name": display_name,
                "enabled_capabilities": capabilities,
                "settings": settings,
            },
        )
    return ApiPayload(result=updated, ui_url=services.urls.provider_connection(connection_id))


async def test_provider_connection(
    connection_id: ConnectionId, ctx: Context, models: dict[str, str] | None = None
) -> ApiPayload:
    """Test a connection: the key, and optionally one model per capability ({"llm": "gpt-5"})."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        status = await services.api.post(
            f"/providers/connections/{segment(connection_id)}/test", json={"models": models or {}}
        )
    return ApiPayload(result=status, ui_url=services.urls.provider_connection(connection_id))


async def list_provider_models(
    connection_id: ConnectionId,
    ctx: Context,
    capability: ProviderCapability | None = None,
    *,
    live: bool = False,
) -> ApiPayload:
    """List the models of a connection, optionally for one capability. live asks the provider."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        models = await services.api.get(
            f"/providers/connections/{segment(connection_id)}/models",
            params={"capability": capability, "live": live},
        )
    return ApiPayload(result=models)


async def get_role_defaults(ctx: Context) -> ApiPayload:
    """Read the default model of each role (llm, enrichment_llm, embedding, decision, rerank)."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        defaults = await services.api.get("/providers/defaults")
    return ApiPayload(result=defaults, ui_url=services.urls.models())


async def set_role_defaults(
    defaults: Annotated[
        dict[str, ProviderSelection | None],
        Field(description="Role to {connection_id, model}; null clears the role."),
    ],
    ctx: Context,
) -> ApiPayload:
    """Set the default model of one or more roles."""
    services = services_of(ctx)
    body: dict[str, JsonValue] = {
        role: selection.model_dump() if selection else None for role, selection in defaults.items()
    }
    with api_errors_to_tool_errors():
        updated = await services.api.put("/providers/defaults", json={"defaults": body})
    first_role = next(iter(defaults), None)
    return ApiPayload(
        result=updated,
        ui_url=services.urls.provider_role(first_role) if first_role else services.urls.models(),
    )


async def list_local_models(
    ctx: Context, capability: ProviderCapability | None = None
) -> ApiPayload:
    """List the local models (embedding and rerank) and whether each is downloaded."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        models = await services.api.get(
            "/providers/local-models", params={"capability": capability}
        )
    return ApiPayload(result=models)


async def download_local_model(
    model_id: Annotated[str, Field(min_length=1)],
    capability: ProviderCapability,
    ctx: Context,
    *,
    accept_remote_code: bool = False,
) -> ApiPayload:
    """Download a local model. A model that needs remote code needs the user's agreement first."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        model = await services.api.post(
            "/providers/local-models/download",
            json={
                "model_id": model_id,
                "capability": capability,
                "accept_remote_code": accept_remote_code,
            },
        )
    return ApiPayload(result=model, next_step="Call list_local_models until its state is ready.")


async def delete_local_model(
    model_id: Annotated[str, Field(min_length=1)], ctx: Context
) -> ApiPayload:
    """Delete a downloaded local model from disk. Confirm with the user first."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        await services.api.delete("/providers/local-models", params={"model_id": model_id})
    return ApiPayload(result={"deleted": model_id})


async def delete_provider_connections(
    connection_ids: Annotated[list[str], Field(min_length=1)], ctx: Context
) -> ApiPayload:
    """Delete provider connections. This cannot be undone: confirm with the user."""
    services = services_of(ctx)
    with api_errors_to_tool_errors():
        outcome = await services.api.post(
            "/providers/connections/batch-delete", json={"connection_ids": connection_ids}
        )
    return ApiPayload(result=outcome)


async def _provider_type(services: AgentServices, provider_type: str) -> ProviderTypeView:
    with api_errors_to_tool_errors():
        catalog = ProviderTypeCatalog.model_validate(await services.api.get("/providers/types"))
    known = {entry.provider_type: entry for entry in catalog.types}
    if provider_type not in known:
        with api_errors_to_tool_errors():
            raise UnknownConnectionTypeError(
                connection_type=provider_type, known_types=sorted(known)
            )
    return known[provider_type]


def register_provider_tools(mcp: FastMCP) -> None:
    mcp.tool(list_provider_types, annotations=READ_ONLY)
    mcp.tool(list_provider_connections, annotations=READ_ONLY)
    mcp.tool(prepare_provider_connection, annotations=CREATES)
    mcp.tool(update_provider_connection, annotations=CHANGES)
    mcp.tool(test_provider_connection, annotations=CHANGES)
    mcp.tool(list_provider_models, annotations=READ_ONLY)
    mcp.tool(get_role_defaults, annotations=READ_ONLY)
    mcp.tool(set_role_defaults, annotations=CHANGES)
    mcp.tool(list_local_models, annotations=READ_ONLY)
    mcp.tool(download_local_model, annotations=CREATES)
    mcp.tool(delete_local_model, annotations=DESTRUCTIVE)
    mcp.tool(delete_provider_connections, annotations=DESTRUCTIVE)
