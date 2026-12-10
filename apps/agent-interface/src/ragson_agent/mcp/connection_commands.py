import shlex
from collections.abc import Mapping, Sequence
from typing import Literal

from ragson_agent.mcp.commands import RAGSON_COMMAND
from ragson_agent.mcp.schemas.connections import SECRET_FIELD_KINDS, CredentialFieldView
from ragson_agent.settings import DEFAULT_WEB_URL

ConnectionDomain = Literal["providers", "infrastructure"]


def cli_command_for(
    domain: ConnectionDomain,
    connection_type: str,
    *,
    display_name: str,
    capabilities: Sequence[str],
    settings: Mapping[str, str],
    web_url: str,
) -> str:
    arguments = shlex.split(RAGSON_COMMAND)
    if web_url != DEFAULT_WEB_URL:
        arguments += ["--web-url", web_url]
    arguments += [domain, "add", connection_type, "--name", display_name]
    for capability in capabilities:
        arguments += ["--capability", capability]
    for setting_name, setting_value in settings.items():
        arguments += ["--setting", f"{setting_name}={setting_value}"]
    return shlex.join(arguments)


def required_secret_names(fields: Sequence[CredentialFieldView]) -> list[str]:
    return [field.name for field in fields if field.kind in SECRET_FIELD_KINDS and field.required]


def optional_secret_names(fields: Sequence[CredentialFieldView]) -> list[str]:
    return [
        field.name for field in fields if field.kind in SECRET_FIELD_KINDS and not field.required
    ]
