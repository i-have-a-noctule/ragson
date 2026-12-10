import sys
from collections.abc import Sequence
from typing import TextIO

import typer

from ragson_agent.cli.errors import SecretInputError
from ragson_agent.cli.schemas import CredentialField


def read_secrets(
    fields: Sequence[CredentialField], *, from_stdin: bool, stdin: TextIO | None = None
) -> dict[str, str]:
    if from_stdin:
        return _secret_from_stdin(fields, stdin or sys.stdin)
    secrets: dict[str, str] = {}
    for field in fields:
        secret = typer.prompt(
            f"{field.name} (hidden{'' if field.required else ', Enter to skip'})",
            hide_input=True,
            default=None if field.required else "",
            show_default=False,
        )
        if secret:
            secrets[field.name] = secret
    return secrets


def _secret_from_stdin(fields: Sequence[CredentialField], stdin: TextIO) -> dict[str, str]:
    if len(fields) != 1:
        names = ", ".join(field.name for field in fields) or "none"
        raise SecretInputError(
            f"--secret-stdin reads exactly one secret, and this connection has: {names}"
        )
    secret = stdin.readline().rstrip("\r\n")
    if not secret:
        raise SecretInputError(f"stdin gave no value for {fields[0].name}")
    return {fields[0].name: secret}
