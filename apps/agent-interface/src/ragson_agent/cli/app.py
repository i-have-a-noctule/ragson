from typing import Annotated

import typer

from ragson_agent.api_client import RagsonApi
from ragson_agent.cli.connections import infrastructure_app, providers_app
from ragson_agent.cli.runner import run_command, settings_of
from ragson_agent.cli.schemas import CliState
from ragson_agent.cli.setup_token_file import SETUP_TOKEN_FILE, read_setup_token
from ragson_agent.mcp.server import main as serve_mcp
from ragson_agent.settings import AgentSettings
from ragson_agent.ui_urls import UiUrls

MCP_SERVER_NAME = "ragson"

app = typer.Typer(
    help="Ragson from a terminal: the first admin and the connections that need a secret.",
    no_args_is_help=True,
)
app.add_typer(providers_app, name="providers")
app.add_typer(infrastructure_app, name="infrastructure")


@app.callback()
def global_options(
    ctx: typer.Context,
    web_url: Annotated[
        str | None,
        typer.Option("--web-url", help="The Ragson web URL; the API is this URL plus /api."),
    ] = None,
) -> None:
    ctx.obj = CliState(web_url=web_url)


@app.command("setup")
def setup(ctx: typer.Context) -> None:
    """Create the first admin. The setup token is read from data/auth/setup-token."""
    settings = settings_of(ctx)
    setup_token = read_setup_token(settings.data_directory)
    if setup_token is None:
        setup_token = typer.prompt("Setup token (from the server log, hidden)", hide_input=True)
    else:
        typer.echo(f"Setup token read from {settings.data_directory / SETUP_TOKEN_FILE}")
    username = typer.prompt("Username")
    password = typer.prompt("Password (hidden)", hide_input=True, confirmation_prompt=True)
    run_command(_set_up_admin(settings, setup_token, username, password))


async def _set_up_admin(
    settings: AgentSettings, setup_token: str, username: str, password: str
) -> None:
    async with RagsonApi.without_token(settings) as api:
        await api.post(
            "/auth/setup",
            json={"setup_token": setup_token, "username": username, "password": password},
        )
    typer.secho(f"Admin {username} created.", fg=typer.colors.GREEN)
    typer.echo(f"  Sign in at {UiUrls(web_url=settings.web_url).sign_in()}")


@app.command("mcp")
def mcp() -> None:
    """Start the Ragson MCP server, so coding agents can drive Ragson."""
    serve_mcp()


@app.command("mcp-command")
def mcp_command(ctx: typer.Context) -> None:
    """Print the command that registers the Ragson MCP server in Claude Code."""
    settings = settings_of(ctx)
    typer.echo(f"claude mcp add --transport http {MCP_SERVER_NAME} {settings.mcp_url}")


def main() -> None:
    app()
