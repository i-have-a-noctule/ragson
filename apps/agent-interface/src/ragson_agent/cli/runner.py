import asyncio
from collections.abc import Coroutine
from typing import Any

import typer

from ragson_agent.cli.schemas import CliState
from ragson_agent.errors import RagsonAgentError, RagsonApiError
from ragson_agent.settings import AgentSettings

FAILURE_EXIT_CODE = 1


def settings_of(ctx: typer.Context) -> AgentSettings:
    settings = AgentSettings()
    state = ctx.find_object(CliState)
    if state is None or state.web_url is None:
        return settings
    return settings.model_copy(update={"web_url": state.web_url.rstrip("/")})


def run_command(command: Coroutine[Any, Any, None]) -> None:
    try:
        asyncio.run(command)
    except RagsonApiError as error:
        typer.secho(error.detail, fg=typer.colors.RED, err=True)
        raise typer.Exit(FAILURE_EXIT_CODE) from error
    except RagsonAgentError as error:
        typer.secho(str(error), fg=typer.colors.RED, err=True)
        raise typer.Exit(FAILURE_EXIT_CODE) from error
