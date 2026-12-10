from collections.abc import Sequence
from dataclasses import dataclass
from typing import Annotated
from urllib.parse import quote

import typer
from pydantic import JsonValue

from ragson_agent.api_client import RagsonApi
from ragson_agent.cli.errors import SettingFormatError
from ragson_agent.cli.runner import run_command, settings_of
from ragson_agent.cli.schemas import (
    ConnectionCreated,
    ConnectionDomain,
    ConnectionTestOutcome,
    ConnectionType,
    CredentialField,
    InfrastructureTypeCatalog,
    ProviderTypeCatalog,
)
from ragson_agent.cli.secret_input import read_secrets
from ragson_agent.errors import UnknownConnectionTypeError
from ragson_agent.settings import AgentSettings
from ragson_agent.ui_urls import UiUrls

SETTING_SEPARATOR = "="

providers_app = typer.Typer(
    help="Model provider connections. Secrets are asked with a hidden prompt.",
    no_args_is_help=True,
)
infrastructure_app = typer.Typer(
    help="Store connections. Secrets are asked with a hidden prompt.", no_args_is_help=True
)

NameOption = Annotated[str, typer.Option("--name", help="The name shown in Ragson.")]
NewNameOption = Annotated[str | None, typer.Option("--name", help="A new name.")]
SettingOption = Annotated[
    list[str] | None,
    typer.Option("--setting", help="key=value for a field that is not secret; repeat it."),
]
SecretStdinOption = Annotated[
    bool,
    typer.Option("--secret-stdin", help="Read the one secret from stdin instead of a prompt."),
]
SecretFieldOption = Annotated[
    list[str] | None,
    typer.Option("--secret", help="A secret field to replace; you are asked for its value."),
]


@dataclass(frozen=True)
class ConnectionChange:
    connection_type: str
    display_name: str | None
    capabilities: Sequence[str]
    raw_settings: Sequence[str]
    secret_names: Sequence[str]
    secret_stdin: bool


@providers_app.command("add")
def add_provider(
    ctx: typer.Context,
    provider_type: str,
    *,
    name: NameOption,
    capabilities: Annotated[
        list[str], typer.Option("--capability", help="llm, embedding, decision or rerank.")
    ],
    setting: SettingOption = None,
    secret_stdin: SecretStdinOption = False,
) -> None:
    """Connect a model provider: ragson providers add openai --name OpenAI --capability llm"""
    change = ConnectionChange(provider_type, name, capabilities, setting or [], [], secret_stdin)
    run_command(_add_connection(settings_of(ctx), ConnectionDomain.PROVIDERS, change))


@providers_app.command("update")
def update_provider(
    ctx: typer.Context,
    connection_id: str,
    *,
    name: NewNameOption = None,
    setting: SettingOption = None,
    secret: SecretFieldOption = None,
    secret_stdin: SecretStdinOption = False,
) -> None:
    """Change a provider connection. Only the secrets named with --secret are asked."""
    change = ConnectionChange("", name, [], setting or [], secret or [], secret_stdin)
    run_command(
        _update_connection(settings_of(ctx), ConnectionDomain.PROVIDERS, connection_id, change)
    )


@infrastructure_app.command("add")
def add_infrastructure(
    ctx: typer.Context,
    infrastructure_type: str,
    *,
    name: NameOption,
    setting: SettingOption = None,
    secret_stdin: SecretStdinOption = False,
) -> None:
    """Connect a store: ragson infrastructure add qdrant --name Cloud --setting url=https://..."""
    change = ConnectionChange(infrastructure_type, name, [], setting or [], [], secret_stdin)
    run_command(_add_connection(settings_of(ctx), ConnectionDomain.INFRASTRUCTURE, change))


@infrastructure_app.command("update")
def update_infrastructure(
    ctx: typer.Context,
    connection_id: str,
    *,
    name: NewNameOption = None,
    setting: SettingOption = None,
    secret: SecretFieldOption = None,
    secret_stdin: SecretStdinOption = False,
) -> None:
    """Change a store connection. Only the secrets named with --secret are asked."""
    change = ConnectionChange("", name, [], setting or [], secret or [], secret_stdin)
    run_command(
        _update_connection(settings_of(ctx), ConnectionDomain.INFRASTRUCTURE, connection_id, change)
    )


async def _add_connection(
    agent_settings: AgentSettings, domain: ConnectionDomain, change: ConnectionChange
) -> None:
    connection_settings = _settings_from(change.raw_settings)
    async with RagsonApi.from_settings(agent_settings) as api:
        connection_type = await _connection_type(api, domain, change.connection_type)
        secret_fields = [field for field in connection_type.credential_fields if field.is_secret]
        if secret_fields:
            typer.echo(
                f"{connection_type.display_name} needs: "
                f"{', '.join(field.name for field in secret_fields)}"
            )
        secrets = read_secrets(secret_fields, from_stdin=change.secret_stdin)
        body: dict[str, JsonValue] = {
            _type_key(domain): change.connection_type,
            "display_name": change.display_name,
            "settings": dict(connection_settings),
            "secrets": dict(secrets),
        }
        if domain == ConnectionDomain.PROVIDERS:
            body["enabled_capabilities"] = list(change.capabilities)
        created = ConnectionCreated.model_validate(
            await api.post(f"/{domain}/connections", json=body)
        )
        outcome = await _test_connection(api, domain, created.connection_id)
    typer.secho(
        f"Connection {created.connection_id} created. Test: {outcome.state}",
        fg=typer.colors.GREEN,
    )
    typer.echo(f"  Open {_connection_url(agent_settings, domain, created.connection_id)}")


async def _update_connection(
    agent_settings: AgentSettings,
    domain: ConnectionDomain,
    connection_id: str,
    change: ConnectionChange,
) -> None:
    connection_settings = _settings_from(change.raw_settings)
    secret_fields = [
        CredentialField(name=secret_name, kind="secret", required=True)
        for secret_name in change.secret_names
    ]
    secrets = read_secrets(secret_fields, from_stdin=change.secret_stdin) if secret_fields else {}
    body: dict[str, JsonValue] = {
        "display_name": change.display_name,
        "settings": dict(connection_settings) if connection_settings else None,
        "secrets": dict(secrets) if secrets else None,
    }
    async with RagsonApi.from_settings(agent_settings) as api:
        await api.patch(f"/{domain}/connections/{quote(connection_id, safe='')}", json=body)
        outcome = await _test_connection(api, domain, connection_id)
    typer.secho(f"Connection {connection_id} updated. Test: {outcome.state}", fg=typer.colors.GREEN)
    typer.echo(f"  Open {_connection_url(agent_settings, domain, connection_id)}")


async def _connection_type(
    api: RagsonApi, domain: ConnectionDomain, type_name: str
) -> ConnectionType:
    catalog_model = (
        ProviderTypeCatalog if domain == ConnectionDomain.PROVIDERS else InfrastructureTypeCatalog
    )
    catalog = catalog_model.model_validate(await api.get(f"/{domain}/types"))
    known = {connection_type.type_name: connection_type for connection_type in catalog.types}
    if type_name not in known:
        raise UnknownConnectionTypeError(connection_type=type_name, known_types=sorted(known))
    return known[type_name]


async def _test_connection(
    api: RagsonApi, domain: ConnectionDomain, connection_id: str
) -> ConnectionTestOutcome:
    test_body: dict[str, JsonValue] | None = (
        {"models": {}} if domain == ConnectionDomain.PROVIDERS else None
    )
    return ConnectionTestOutcome.model_validate(
        await api.post(
            f"/{domain}/connections/{quote(connection_id, safe='')}/test", json=test_body
        )
    )


def _type_key(domain: ConnectionDomain) -> str:
    return "provider_type" if domain == ConnectionDomain.PROVIDERS else "infrastructure_type"


def _connection_url(settings: AgentSettings, domain: ConnectionDomain, connection_id: str) -> str:
    urls = UiUrls(web_url=settings.web_url)
    if domain == ConnectionDomain.PROVIDERS:
        return urls.provider_connection(connection_id)
    return urls.infrastructure_connection(connection_id)


def _settings_from(raw_settings: Sequence[str]) -> dict[str, str]:
    parsed: dict[str, str] = {}
    for raw_setting in raw_settings:
        name, separator, setting_value = raw_setting.partition(SETTING_SEPARATOR)
        if not separator or not name:
            raise SettingFormatError(raw_setting=raw_setting)
        parsed[name] = setting_value
    return parsed
